// Render the exact preview and download from the same canvas. Notes stay on this device.
(() => {
  const $ = (id) => document.getElementById(id);
  const maker = $('tag-maker'),
    note = $('tag-note'),
    save = $('save-tag');
  const canvas = $('tag-image'),
    ctx = canvas.getContext('2d');
  const notes = Memes.shuffle([
    'A little something for someone who makes work feel less like work.',
    'I checked the nice list twice. You made it both times.',
    'May your coffee be strong and your meetings be short.',
    'Sent from the North Pole, delivered via the office pantry.',
    'A tiny thank you for all the times you made the team smile.',
    'Wrapped with care, a little chaos and way too much tape.',
    'Wishing you good chai, great company and zero unread emails.',
    'The elves voted. You deserve a treat.',
  ]);
  let assets,
    index = 0;
  function nextNote() {
    note.value = notes[index++ % notes.length];
    draw();
    FX.Sound.pop();
  }
  function textBlock(text, y, width, maxHeight, font, size, color) {
    // Wrap long names, unbroken words and text in scripts without spaces.
    const chars =
      typeof Intl.Segmenter === 'function'
        ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
        : Array.from(text);
    let lines;
    for (; size >= 16; size -= 2) {
      ctx.font = font.replace('SIZE', size);
      lines = [''];
      for (const char of chars) {
        let line = lines[lines.length - 1] + char;
        if (ctx.measureText(line).width > width) {
          let at = line.lastIndexOf(' ');
          if (at < line.length * 0.45) at = line.length - char.length;
          lines[lines.length - 1] = line.slice(0, at).trim();
          lines.push(line.slice(at).trimStart());
        } else lines[lines.length - 1] = line;
      }
      if (lines.length * size * 1.22 <= maxHeight) break;
    }
    ctx.fillStyle = color;
    lines.forEach((line, i) =>
      ctx.fillText(line, 920, y + (i - (lines.length - 1) / 2) * size * 1.22, width),
    );
  }
  function draw() {
    if (!assets) return;
    const [houses, characters, logo, twilight] = assets;
    ctx.drawImage(twilight, 0, 0, 1400, 880);
    ctx.fillStyle = '#51173061';
    ctx.fillRect(0, 0, 1400, 880);
    ctx.fillStyle = '#fff5d7';
    for (let i = 0; i < 144; i++) {
      const x = (i * 349) % 1400,
        y = (i * 157) % 875;
      if (x > 460 && x < 1290 && y > 80 && y < 720) continue;
      ctx.beginPath();
      ctx.arc(x, y, 1 + (i % 4), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.drawImage(houses, 0, 480, 1400, 400);
    ctx.drawImage(characters, 0, 0, characters.width * 0.55, characters.height, 35, 235, 500, 605);
    ctx.fillStyle = '#fff4df';
    ctx.beginPath();
    ctx.roundRect(100, 76, 300, 130, 30);
    ctx.fill();
    ctx.drawImage(logo, 128, 98, 244, 85);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    textBlock('Merry Christmas!', 154, 780, 116, 'SIZEpx Lilita', 85, '#fff8df');
    textBlock($('giftee-name').textContent, 322, 742, 188, 'SIZEpx Lilita', 123, '#ffe077');
    textBlock(note.value.trim().replace(/\s+/g, ' '), 510, 710, 162, '800 SIZEpx Nunito', 43, '#fffbee');
    textBlock('From your Secret Santa', 667, 640, 82, 'SIZEpx Lilita', 51, '#ffeaa5');
    ctx.strokeStyle = '#fff4ceaa';
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 12]);
    ctx.beginPath();
    ctx.roundRect(24, 24, 1352, 832, 35);
    ctx.stroke();
  }

  $('make-tag').onclick = async () => {
    maker.showModal();
    save.disabled = true;
    try {
      if (!assets) {
        await document.fonts.ready;
        assets = await Promise.all(
          ['village', 'duo', 'lets-tute', 'twilight'].map(async (key) => {
            const img = new Image();
            img.src = '/art/' + key + '.webp';
            await img.decode();
            return img;
          }),
        );
      }
      if (!maker.open) return;
      nextNote();
      save.disabled = false;
      $('tag-info').textContent = 'The tag includes your giftee’s name. Keep your own name out of the note.';
    } catch {
      $('tag-info').textContent = 'Couldn’t load the artwork. Close the tag and try again.';
    }
  };
  $('shuffle-note').onclick = nextNote;
  note.oninput = draw;
  save.onclick = () => {
    const a = document.createElement('a');
    a.download = 'secret-santa-tag.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
    FX.Sound.pop();
  };
  maker.addEventListener('close', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    note.value = '';
  });
})();
