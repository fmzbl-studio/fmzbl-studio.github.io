(() => {
  const figure = document.querySelector('.hero figure');
  const svg = figure?.querySelector('svg');
  if (!svg) return;

  const shapes = svg.querySelectorAll(':scope > path');
  const disc = svg.querySelector(':scope > .disc');
  const clipDisc = svg.querySelector('clipPath circle.disc');
  const coralMask = svg.querySelector('g[clip-path] path');

  // Keep the three original spiral arcs and the two original coral fills in
  // their existing paint order. The coral silhouette moves with the spiral,
  // so its upper ends remain tucked beneath the coral edge throughout.
  shapes[0]?.classList.add('motion-spiral');
  shapes[1]?.classList.add('motion-coral');
  coralMask?.classList.add('motion-coral');
  disc?.classList.add('motion-disc');
  clipDisc?.classList.add('motion-disc');
  svg.querySelector('.dot')?.classList.add('motion-hidden-dot');
  figure.classList.add('motion-ready');
})();
