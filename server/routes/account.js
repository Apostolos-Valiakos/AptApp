// Login, signup and the logged-in user's own profile: /api/v1/login, /signup, /profile.
// Moved out of server.js; helpers that still live there are handed over when
// it mounts this router (see "Area routers" near the end of server.js).
const express = require("express");
const { genderOf } = require("../domain/common");
const { asyncHandler, withTransaction } = require("../http");
const pool = require("../db");
const bcrypt = require("bcrypt");
const { passwordProblem } = require("../domain/common");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");

module.exports = function accountRouter({
  authenticateToken,
  isSessionToken,
  loginLimiter,
  notForClients,
  requireAnalyticsAccess,
  signReauth,
  signupLimiter,
}) {
  const router = express.Router();

  // Retyping the password to open a sensitive page. Counted per person, and
  // only wrong attempts, since a right one is needed every time a page opens.
  // Not 401: that means an expired login, and sends the app to the login page.
  const reauthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => String(req.user.userId),
    validate: false,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "too_many_attempts" },
  });
  router.post("/reauth", authenticateToken, requireAnalyticsAccess, reauthLimiter, asyncHandler(async (req, res) => {
    const password = String(req.body?.password || "");
    const { rows } = await pool.query("SELECT password FROM users WHERE id = $1 AND is_active IS NOT FALSE", [req.user.userId]);
    if (!rows[0] || !(await bcrypt.compare(password, rows[0].password))) {
      return res.status(403).json({ error: "wrong_password" });
    }
    res.json({ token: signReauth(req.user) });
  }, { log: "Reauth error:" }));

  router.post("/login", loginLimiter, asyncHandler(async (req, res) => {
    const { username, password } = req.body;
    // 1. Find user by username only (don't check password in SQL)
    const result = await pool.query(
      `SELECT u.*, s.name as shop_name, s.status as shop_status, s.force_hide_cash as shop_force_hide_cash,
              s.force_hide_cash_locked_by as shop_force_hide_cash_locked_by,
              -- The name the phone login greets with next time («Καλημέρα, Μαρία»).
              COALESCE(NULLIF(btrim(st.name), ''), NULLIF(btrim(c.first_name), '')) AS display_name
       FROM users u
       LEFT JOIN shops s ON u.shop_id = s.id
       LEFT JOIN staff st ON st.id = u.staff_id
       LEFT JOIN clients c ON c.id = u.client_id
       WHERE u.username = $1`,
      [username],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid credentials", code: "invalid_credentials" });
    }

    const user = result.rows[0];

    // 2. Compare the provided password with the hashed password in DB
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.status(401).json({ error: "Invalid credentials", code: "invalid_credentials" });
    }

    // 2b. Block login for suspended/cancelled shops and deactivated accounts.
    // user.shop_id is null for a platform "owner", who is never shop-scoped.
    if (user.shop_id && user.shop_status && user.shop_status !== "active") {
      return res.status(403).json({
        error: `This shop is currently ${user.shop_status}. Please contact support.`,
        code: "shop_inactive",
      });
    }
    if (user.is_active === false) {
      return res.status(403).json({ error: "This account has been deactivated.", code: "account_deactivated" });
    }

    // 3. Generate Token
    const token = jwt.sign(
      {
        userId: user.id,
        username: user.username,
        role: user.role,
        shopId: user.shop_id,
        staffId: user.staff_id,
        clientId: user.client_id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "24h" },
    );

    // Never the password's hash: the row goes to the browser as it is.
    const { password: _hash, ...safeUser } = user;
    res.json({ token, user: safeUser });
  }, { log: "Login Error:", message: "Login failed" }));

  // --- PROFILE ROUTE ---
  router.put("/profile", authenticateToken, notForClients, asyncHandler(async (req, res) => {
    const { firstName, lastName, email, phone } = req.body;
    const answer = await withTransaction(async (client) => {
      if (req.user.staffId) {
        const fullName = `${firstName} ${lastName}`.trim();
        await client.query(
          `UPDATE staff SET name = $1, email = $2, phone = $3 WHERE id = $4`,
          [fullName, email, phone || null, req.user.staffId],
        );
      }

      return { success: true };
    });
    res.json(answer);
  }));

  router.get("/profile", authenticateToken, notForClients, asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `
      SELECT 
        u.id as user_id, 
        u.username, 
        u.role, 
        u.ui_design,
        u.ui_phone_design,
        s.name as shop_name,
        s.id as shop_id,
        s.ergotherapia as ergotherapia,
        s.physiotherapia as physiotherapia,
        s.logotherapia as logotherapia,
        s.reply_email as shop_reply_email,
        s.phone as shop_phone,
        s.address as shop_address,
        s.website as shop_website,
        s.slot_min_time,
        s.slot_max_time,
        s.show_weekends,
        s.reminder_hours_before,
        s.self_booking_enabled,
        s.portal_min_notice_minutes,
        s.cancellation_note,
        s.google_review_url,
        st.id as staff_id,
        st.name as staff_name,
        st.email as staff_email,
        st.phone as staff_phone,
        st.photo_url as staff_photo_url,
        st.specialty
      FROM users u
      LEFT JOIN shops s ON u.shop_id = s.id
      LEFT JOIN staff st ON u.staff_id = st.id
      WHERE u.id = $1
    `,
      [req.user.userId],
    );

    if (rows.length === 0)
      return res.status(404).json({ error: "User not found" });

    const profile = rows[0];
    if (!profile.staff_id) {
      delete profile.staff_name;
      delete profile.staff_email;
      delete profile.staff_phone;
      delete profile.specialty;
    }

    res.json(profile);
  }));

  // Each user's own choice of the new design or the classic one, kept on the
  // account so it follows them: one for computers (classic until they switch)
  // and one for phones (the new phone design until they switch).
  const UI_DESIGNS = ["classic", "new"];
  router.get("/profile/design", authenticateToken, notForClients, asyncHandler(async (req, res) => {
    const { rows } = await pool.query(`SELECT ui_design, ui_phone_design FROM users WHERE id = $1`, [req.user.userId]);
    if (rows.length === 0) return res.status(404).json({ error: "User not found" });
    res.json({ design: rows[0].ui_design, phone_design: rows[0].ui_phone_design });
  }));

  // Either or both: { design } for computers, { phone_design } for phones.
  router.put("/profile/design", authenticateToken, notForClients, asyncHandler(async (req, res) => {
    const { design, phone_design } = req.body;
    if (design === undefined && phone_design === undefined) return res.status(400).json({ error: "invalid_design" });
    if (design !== undefined && !UI_DESIGNS.includes(design)) return res.status(400).json({ error: "invalid_design" });
    if (phone_design !== undefined && !UI_DESIGNS.includes(phone_design)) return res.status(400).json({ error: "invalid_design" });
    const { rows } = await pool.query(
      `UPDATE users SET ui_design = COALESCE($1, ui_design), ui_phone_design = COALESCE($2, ui_phone_design)
        WHERE id = $3 RETURNING ui_design, ui_phone_design`,
      [design ?? null, phone_design ?? null, req.user.userId],
    );
    if (rows.length === 0) return res.status(404).json({ error: "User not found" });
    res.json({ design: rows[0].ui_design, phone_design: rows[0].ui_phone_design });
  }));

  router.put("/profile/password", authenticateToken, notForClients, asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    if (passwordProblem(newPassword)) return res.status(400).json({ error: passwordProblem(newPassword) });
    // 1. Fetch current hashed password
    const { rows } = await pool.query(
      "SELECT password FROM users WHERE id = $1",
      [req.user.userId],
    );
    if (rows.length === 0)
      return res.status(404).json({ error: "User not found" });

    const user = rows[0];

    // 2. Securely compare current password
    const match = await bcrypt.compare(currentPassword, user.password);
    if (!match) {
      return res.status(400).json({ error: "Incorrect current password" });
    }

    // 3. Hash the NEW password
    const hashedPassword = await bcrypt.hash(newPassword, 12);

    // 4. Update DB
    await pool.query("UPDATE users SET password = $1 WHERE id = $2", [
      hashedPassword,
      req.user.userId,
    ]);
    res.json({ success: true });
  }));

  // Signup Endpoint
  router.post("/signup", signupLimiter, asyncHandler(async (req, res) => {
    const { token, password } = req.body;
    if (passwordProblem(password)) return res.status(400).json({ error: passwordProblem(password) });
    // Required at sign-up; the client's own answer replaces any guess on file.
    const gender = genderOf(req.body.gender);
    if (!gender) return res.status(400).json({ error: "gender_required" });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // Only an invite link signs up (a login token has a role, not an email).
    if (isSessionToken(decoded) || !decoded.email || !decoded.clientId) {
      return res.status(400).json({ error: "Invalid or expired invitation link" });
    }

    const userCheck = await pool.query(
      "SELECT id FROM users WHERE username = $1",
      [decoded.email],
    );
    if (userCheck.rows.length > 0)
      return res
        .status(400)
        .json({ error: "An account with this email already exists" });

    const hashedPassword = await bcrypt.hash(password, 12);

    await pool.query(
      `INSERT INTO users (username, password, role, shop_id, client_id) VALUES ($1, $2, 'client', $3, $4)`,
      [decoded.email, hashedPassword, decoded.shopId, decoded.clientId],
    );
    await pool.query("UPDATE clients SET gender = $1 WHERE id = $2 AND shop_id = $3", [gender, decoded.clientId, decoded.shopId]);

    res.json({ success: true });
  }, {
    mapError: (err) => {
      console.error(err);
      return { status: 400, body: { error: "Invalid or expired invitation link" } };
    },
  }));

  return router;
};
