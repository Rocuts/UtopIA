/**
 * Un `aria-label` sobre el `<div>` genérico de ECharts no se anuncia (ARIA lo
 * prohíbe sin rol): el gráfico es una imagen con texto alternativo. Se esparce
 * porque los tipos de `echarts-for-react` no declaran `role`, aunque el
 * componente lo pasa al `<div>`.
 */
export const CHART_IMAGE = { role: 'img' } as const;
