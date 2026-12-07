/* Divide a single logical paragraph among the physical regions returned by PDF extraction. */
(function (PR) {
  "use strict";
  function slots(regions) {
    const result = regions
      .filter(
        (r) =>
          Number.isInteger(r.page) &&
          r.box?.length === 4 &&
          r.box.every(Number.isFinite) &&
          r.box[2] > r.box[0] &&
          r.box[3] > r.box[1],
      )
      .map((r) => ({ page: r.page, box: [...r.box] }));
    // A short first-column label and the longer row below it can be grouped as one rectangle.
    // Divide that L-shaped area where adjacent, same-baseline labels start.
    for (let i = 0; i < result.length; i++) {
      const { page, box: b } = result[i];
      const adjacent = result
        .slice(i + 1)
        .filter(
          (r) =>
            r.page === page &&
            Math.abs(r.box[1] - b[1]) < 0.004 &&
            r.box[0] > b[0] &&
            r.box[0] < b[2] &&
            r.box[3] < b[3] - 0.003,
        );
      if (!adjacent.length) continue;
      const y = Math.max(...adjacent.map((r) => r.box[3]));
      const last = result.findLastIndex((r) => r.page === page && Math.abs(r.box[1] - b[1]) < 0.004);
      result.splice(last + 1, 0, { page, box: [b[0], y, b[2], b[3]] });
      result[i].box = [b[0], b[1], Math.min(...adjacent.map((r) => r.box[0])), y];
    }
    return result;
  }
  function slices(text, regions) {
    const lines = [...text.matchAll(/[^\n]+/g)].filter((m) => m[0].trim());
    if (lines.length === regions.length) return lines.map((m) => ({ value: m[0], start: m.index }));
    const area = regions.map(({ box: b }) => (b[2] - b[0]) * (b[3] - b[1]));
    const total = area.reduce((a, b) => a + b, 0);
    const result = [];
    let sum = 0,
      start = 0;
    const boundaries = [...text.matchAll(/(?:\n+|[。！？；.!?;]\s*|[,，、]\s*|\s+)/gu)].map(
      (m) => m.index + m[0].length,
    );
    for (let i = 0; i < regions.length; i++) {
      sum += area[i];
      let end = text.length;
      if (i < regions.length - 1) {
        const remaining = regions.length - 1 - i;
        const ideal = Math.round((text.length * sum) / total);
        end = Math.max(start + 1, Math.min(text.length - remaining, ideal));
        const window = Math.max(3, Math.round((end - start) * 0.3));
        const near = boundaries.filter(
          (k) => k > start && k <= text.length - remaining && Math.abs(end - k) <= window,
        );
        if (near.length) end = near.reduce((a, b) => (Math.abs(a - ideal) <= Math.abs(b - ideal) ? a : b));
        // Preserve Unicode code points across columns.
        if (/[\uD800-\uDBFF]/.test(text[end - 1] || "")) end++;
      }
      end = Math.min(text.length, end);
      result.push({ value: text.slice(start, end), start });
      start = end;
    }
    return result;
  }
  PR.pdfRegionParts = (original, translated, regions, page) => {
    const areas = slots(regions);
    if (!areas.length) return [];
    const english = slices(original, areas),
      local = slices(translated, areas);
    return areas.flatMap((r, i) =>
      r.page === page && local[i].value.trim()
        ? [
            {
              box: r.box,
              original: english[i].value,
              translated: local[i].value,
              enStart: english[i].start,
              zhStart: local[i].start,
            },
          ]
        : [],
    );
  };
})(window.PR);
