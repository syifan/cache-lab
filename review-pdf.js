"use strict";

function createReviewPdf(sections, feedback) {
  const width = 612;
  const height = 792;
  const margin = 44;
  const contentWidth = width - 2 * margin;
  const bottom = height - 54;
  const scale = 2.5;
  const ink = "#162823";
  const muted = "#48615a";
  const images = [];
  let canvas;
  let context;
  let y;
  let sectionTitle = "";

  function style(size, weight = 400, color = ink) {
    context.font = `${weight} ${size}px system-ui, sans-serif`;
    context.fillStyle = color;
  }

  function finishPage() {
    context.fillStyle = "#d1dcd3";
    context.fillRect(margin, height - 37, contentWidth, 1);
    style(9, 400, muted);
    context.fillText("Cache Lab", margin, height - 21);
    context.textAlign = "right";
    context.fillText(String(images.length + 1), width - margin, height - 21);
    context.textAlign = "left";
    const encoded = canvas.toDataURL("image/jpeg", 0.94).split(",")[1];
    images.push(Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0)));
  }

  function startPage(heading, continued = false) {
    if (canvas) finishPage();
    canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    context = canvas.getContext("2d", { alpha: false });
    context.scale(scale, scale);
    context.textBaseline = "top";
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    style(10, 700, muted);
    context.fillText("CACHE LAB SUBMISSION", margin, 36);
    style(24, 700);
    context.fillText(continued ? `${heading} (continued)` : heading, margin, 57);
    y = 100;
  }

  function ensureSpace(space) {
    if (y + space <= bottom) return false;
    startPage(sectionTitle, true);
    return true;
  }

  function wrap(text, available) {
    const lines = [];
    for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (context.measureText(next).width <= available) {
          line = next;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        if (context.measureText(word).width <= available) {
          line = word;
          continue;
        }
        // Keep long unbroken content, including text in languages without spaces.
        for (const character of word) {
          if (line && context.measureText(line + character).width > available) {
            lines.push(line);
            line = "";
          }
          line += character;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  function paragraph(text, size, weight = 400, color = ink) {
    const spacing = size + 4;
    style(size, weight, color);
    for (const line of wrap(text, contentWidth)) {
      if (ensureSpace(spacing)) style(size, weight, color);
      context.fillText(line, margin, y);
      y += spacing;
    }
  }

  function drawTable({ headers, rows: tableRows }) {
    const rows = tableRows.map((row) => row.map((cell) => cell.replaceAll("\n", " / ")));
    const padding = 8;
    const spacing = 14;
    const size = 10.5;
    style(size, 700);
    const widths = headers.map((header) => context.measureText(header).width);
    style(size);
    for (const row of rows) {
      row.forEach((cell, index) => { widths[index] = Math.max(widths[index], context.measureText(cell).width); });
    }
    const total = widths.reduce((sum, cell) => sum + cell + 2 * padding, 0);
    const columns = widths.map((cell) => (cell + 2 * padding) * contentWidth / total);

    function prepare(cells, heading = false) {
      style(size, heading ? 700 : 400);
      const lines = cells.map((text, index) => wrap(text, columns[index] - 2 * padding));
      return { lines, rowHeight: 8 + spacing * Math.max(...lines.map((cell) => cell.length)) };
    }

    function draw({ lines, rowHeight }, heading, alternate) {
      context.fillStyle = heading ? "#dfead9" : alternate ? "#f2f6f0" : "#ffffff";
      context.fillRect(margin, y, contentWidth, rowHeight);
      style(size, heading ? 700 : 400);
      let x = margin;
      lines.forEach((cell, index) => {
        cell.forEach((line, lineIndex) => context.fillText(line, x + padding, y + 4 + lineIndex * spacing));
        x += columns[index];
      });
      y += rowHeight;
    }

    const header = prepare(headers, true);
    const prepared = rows.map((row) => prepare(row));
    ensureSpace(header.rowHeight + prepared[0].rowHeight);
    draw(header, true, false);
    prepared.forEach((row, index) => {
      if (ensureSpace(header.rowHeight + row.rowHeight)) draw(header, true, false);
      draw(row, false, index % 2 === 1);
    });
    y += 9;
  }

  function drawCard(card) {
    ensureSpace(card.blocks[0].headers ? 86 : 66);
    paragraph(card.title, 14, 700);
    y += 4;
    for (const block of card.blocks) {
      if (block.headers) {
        drawTable(block);
        continue;
      }
      if (block.question) {
        style(11, 700);
        ensureSpace(15 * (wrap(block.question, contentWidth).length + 1) + 3);
        paragraph(block.question, 11, 700);
        y += 2;
      }
      paragraph(block.text, 11, 400, block.text === "Not answered" ? muted : ink);
      y += 7;
    }
    y += 6;
  }

  for (const section of sections) {
    sectionTitle = section.title;
    startPage(sectionTitle);
    for (const card of section.predictions) drawCard(card);
    drawCard(section.reflections);
  }
  sectionTitle = feedback.title;
  drawCard(feedback);
  finishPage();
  return makeImagePdf(images, width, height, canvas.width, canvas.height);
}

function makeImagePdf(images, width, height, imageWidth, imageHeight) {
  // PDF object offsets and stream lengths are byte counts, including the binary JPEG data.
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let length = 0;
  function append(value) {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.length;
  }
  function object(...body) {
    const id = offsets.length;
    offsets.push(length);
    append(`${id} 0 obj\n`);
    for (const part of body) append(part);
    append("\nendobj\n");
  }

  append("%PDF-1.4\n");
  append(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object("<< /Type /Catalog /Pages 2 0 R >>");
  const children = images.map((_, index) => `${3 + index * 3} 0 R`).join(" ");
  object(`<< /Type /Pages /Kids [${children}] /Count ${images.length} >>`);
  for (const image of images) {
    const page = offsets.length;
    const paint = `q ${width} 0 0 ${height} 0 0 cm /PageImage Do Q\n`;
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /PageImage ${page + 1} 0 R >> >> /Contents ${page + 2} 0 R >>`);
    object(`<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`,
      image, "\nendstream");
    object(`<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
  }
  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, "0")} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
