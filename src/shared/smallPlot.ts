/**
 * A building left on a smaller plot than its model is made for (`api.placement.grow` answered 'stuck'): the model,
 * drawn so small that it stays within the plot. `made`: the model's own scale and the plot it is made for.
 */
export function onSmallPlot<M extends object>(
  model: M,
  made: { scale: number; w: number; d: number },
  plot: { w?: number; d?: number },
): M & { scale: number } {
  return { ...model, scale: made.scale * Math.min(1, (plot.w ?? 1) / made.w, (plot.d ?? 1) / made.d) }
}
