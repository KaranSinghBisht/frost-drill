/** Anchor connectors to their rendered nodes instead of a fixed SVG grid. */
export function connectDiagram(
  svg: SVGSVGElement,
  nodes: HTMLElement[],
  destination: Element,
) {
  let frame = 0;
  const draw = () => {
    frame = 0;
    const bounds = svg.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const target = destination.getBoundingClientRect();
    const endX = target.left + target.width / 2 - bounds.left;
    const endY = target.top - bounds.top;
    svg.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    nodes.forEach((node, index) => {
      const path = svg.querySelectorAll('path')[index];
      if (!path) return;
      const source = node.getBoundingClientRect();
      const startX = source.left + source.width / 2 - bounds.left;
      const startY = source.bottom - bounds.top;
      const bendY = startY + (endY - startY) * .55;
      const direction = Math.sign(endX - startX);
      const radius = Math.min(18, Math.abs(endX - startX) / 2, (endY - startY) / 4);
      const d = Math.abs(endX - startX) < 1
        ? `M${startX},${startY} V${endY}`
        : `M${startX},${startY} V${bendY - radius} Q${startX},${bendY} ${startX + direction * radius},${bendY} H${endX - direction * radius} Q${endX},${bendY} ${endX},${bendY + radius} V${endY}`;
      path.setAttribute('d', d);
    });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };
  const observer = new ResizeObserver(schedule);
  for (const node of [svg, ...nodes, destination]) observer.observe(node);
  void document.fonts.ready.then(schedule);
  schedule();
}
