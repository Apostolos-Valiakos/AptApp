// Chart colours for the new computer design (docs/redesign/WEB_REDESIGN_PLAN.md
// step 6): the shop's colour first (as readable as the buttons), then fixed
// muted companions that read on the cream page. Chart.js paints on a canvas,
// which can't read CSS variables, so the colours are worked out here from the
// shop's colour rather than taken from `--w-acc`.
import { computed } from "vue";
import { useThemeStore } from "../stores/themes";
import { useWebDesign } from "../composables/useWebDesign";
import { webTokens } from "./webTokens";

export const CHART_COMPANIONS = ["#7c9c8a", "#b9906f", "#8b7fb5", "#6f8fb3", "#b57a8d", "#a3866a", "#8a9a6a", "#c98b6b"];

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

export const chartColours = (shopColour: string) => {
  const acc = webTokens(shopColour).acc;
  return {
    acc,
    // Fill under a line, and the lighter bars (older periods).
    accFill: rgba(acc, 0.12),
    accLight: rgba(acc, 0.35),
    series: [acc, ...CHART_COMPANIONS],
    grid: "#efe7dc",
    ink: "#8f7462",
  };
};
export type ChartColours = ReturnType<typeof chartColours>;

// null while the classic look (or a phone) is shown: the charts keep today's colours.
export const useChartColours = () => {
  const newDesign = useWebDesign();
  const theme = useThemeStore();
  return computed<ChartColours | null>(() => (newDesign.value ? chartColours(theme.primaryColor) : null));
};

// The classic look's main chart colour. It used to be "var(--p-primary-color)",
// which a canvas can't read, so Chart.js drew those bars and lines black. The
// shop's own colour is what the classic buttons show.
export const useChartAccent = () => {
  const colours = useChartColours();
  const theme = useThemeStore();
  return computed(() => colours.value?.acc ?? theme.primaryColor);
};
