// Height reference: MHLW National Health and Nutrition Survey, age 20–29.
const heightReference = {
  male: [171.6, 6.0], female: [158.3, 5.4], all: [164.6, 8.8],
};
const assetCurve = [[0,50],[100,75],[300,90],[500,110],[1000,145],[1500,175],[2000,205],[3000,255]];
// Provisional game curve in 万円. Replace with calibrated curves when statistics are available.
const salaryCurve = [[0,1],[100,20],[200,40],[300,60],[400,80],[500,100],[600,120],[800,160],[1000,190],[1300,235],[1500,255]];
const selfRatings = [[5,30,70],[35,50,70],[35,75,115],[75,95,115],[30,115,170]];
const labels = ['H','A','B','C','D','S'];

function interpolate(value, points) {
  for (let index = 1; index < points.length; index++) {
    const [x1, y1] = points[index];
    if (value <= x1) {
      const [x0, y0] = points[index - 1];
      return y0 + (value - x0) * (y1 - y0) / (x1 - x0);
    }
  }
  return points.at(-1)[1];
}

function rating(value, random) {
  const [min, mode, max] = selfRatings[value - 1];
  const draw = random();
  const range = max - min;
  return Math.round(draw < (mode - min) / range
    ? min + Math.sqrt(draw * range * (mode - min))
    : max - Math.sqrt((1 - draw) * range * (max - mode)));
}

function makeStats(profile, random) {
  const [mean, deviation] = heightReference[profile.sex];
  const heightZScore = (profile.height - mean) / deviation;
  const heightPointsPerDeviation = heightZScore < 0 ? 10 : 25;
  const height = Math.min(255, Math.max(40, Math.round(75 + heightPointsPerDeviation * heightZScore)));
  const age = Math.max(1, 225 - 4 * profile.age);
  const assets = profile.assets < 0 ? 45 : profile.assets >= 3000 ? 255
    : Math.min(250, 5 * Math.round(interpolate(profile.assets, assetCurve) / 5));
  const salary = profile.salary >= 1500 ? 255
    : Math.min(250, Math.max(1, 5 * Math.round(interpolate(profile.salary, salaryCurve) / 5)));
  return [height, age, rating(profile.beauty, random), rating(profile.communication, random), assets, salary];
}

function chooseAbilities(profile, stats, random) {
  const { confirmed, eligible } = statAbilities(profile, stats);
  const selected = confirmed.filter(([, match]) => match).map(([name]) => name);
  const candidates = new Set(eligible.filter(([, match]) => match).map(([name]) => name));
  for (const [name, required] of hobbyRules) {
    if (required.every(hobby => profile.hobbies.includes(hobby))) candidates.add(name);
  }
  for (const name of selected) candidates.delete(name);
  const pool = [...candidates];
  while (selected.length < 3 && pool.length) {
    const index = Math.floor(random() * pool.length);
    selected.push(pool.splice(index, 1)[0]);
  }
  if (!selected.length) {
    const fallback = jobAbilities[profile.job];
    selected.push(fallback[Math.floor(random() * fallback.length)]);
  }
  return selected;
}

function diagnose(profile, random = Math.random) {
  const stats = makeStats(profile, random);
  let nearest;
  let best = Infinity;
  for (const [name, ...baseStats] of pokemonData) {
    const distance = stats.reduce((sum, value, i) => sum + (value - baseStats[i]) ** 2, 0);
    if (distance < best) {
      best = distance;
      nearest = name;
    }
  }
  return {
    nickname: profile.nickname.trim(), pokemon: nearest, stats,
    total: stats.reduce((sum, value) => sum + value, 0),
    abilities: chooseAbilities(profile, stats, random),
  };
}

const get = id => document.getElementById(id);
const form = get('profile');
const resultPanel = get('result');
const canvas = get('card');
const context = canvas.getContext('2d');
let result;

for (const [index, title] of ['かなり低い','低い','普通','高い','かなり高い'].entries()) {
  for (const id of ['beauty', 'communication']) {
    get(id).add(new Option(title, String(index + 1), index === 2, index === 2));
  }
}
for (const job of Object.keys(jobAbilities)) get('job').add(new Option(job, job));

for (const hobby of hobbies) {
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.name = 'hobby';
  checkbox.value = hobby;
  label.append(checkbox, hobby);
  get('hobbies').append(label);
}

const hobbyInputs = [...get('hobbies').querySelectorAll('input')];
get('hobbies').addEventListener('change', () => {
  const count = hobbyInputs.filter(input => input.checked).length;
  get('hobby-count').textContent = count + ' / 3';
  for (const input of hobbyInputs) input.disabled = count >= 3 && !input.checked;
});

function drawCard(target, hideFinances) {
  const ctx = target;
  const width = 800;
  const height = 850;
  ctx.fillStyle = '#141827';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#f4d473';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, width - 48, height - 48);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4d473';
  ctx.font = 'bold 27px system-ui';
  ctx.fillText('ポケ婚　種族値診断', 400, 82);
  ctx.fillStyle = '#f5f1e8';
  ctx.font = '28px system-ui';
  ctx.fillText(result.nickname || 'トレーナー', 400, 130, 680);
  ctx.font = 'bold 62px system-ui';
  ctx.fillText(result.pokemon, 400, 207, 680);

  if (hideFinances) {
    const shown = [0, 1, 2, 3];
    for (const [row, index] of shown.entries()) {
      ctx.fillStyle = '#f5f1e8';
      ctx.font = 'bold 38px system-ui';
      ctx.fillText(labels[index] + '  ' + result.stats[index], 400, 350 + row * 100);
    }
    return;
  }

  const chartOrder = [0, 1, 2, 5, 4, 3];
  const point = (index, radius) => [
    400 + radius * Math.sin(index * Math.PI / 3),
    453 - radius * Math.cos(index * Math.PI / 3),
  ];
  function polygon(radii) {
    ctx.beginPath();
    for (const [i, radius] of radii.entries()) {
      const [x, y] = point(i, radius);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.strokeStyle = '#575f7c';
  ctx.lineWidth = 2;
  for (const scale of [0.25, 0.5, 0.75, 1]) {
    polygon(labels.map(() => 173 * scale));
    ctx.stroke();
  }
  polygon(chartOrder.map(index => 173 * result.stats[index] / 255));
  ctx.fillStyle = '#f4d47355';
  ctx.fill();
  ctx.strokeStyle = '#f4d473';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#f5f1e8';
  ctx.font = 'bold 26px system-ui';
  for (const [position, index] of chartOrder.entries()) {
    const [x, y] = point(position, 208);
    ctx.fillText(labels[index] + result.stats[index], x, y + 8);
  }
  ctx.fillStyle = '#f4d473';
  ctx.font = 'bold 31px system-ui';
  ctx.fillText('合計 ' + result.total, 400, 727);
  ctx.fillStyle = '#f5f1e8';
  ctx.font = '27px system-ui';
  ctx.fillText(result.abilities.join(' ／ '), 400, 783, 680);
}

function drawProfileSheet(ctx, profile, hideFinances) {
  const ink = '#182c3c';
  const accent = '#156756';
  const statNames = ['身長', '年齢', '容姿', 'コミュ力', '純資産', '年収'];

  function text(value, x, y, size, color = ink, bold = false, maxWidth = 680) {
    ctx.fillStyle = color;
    ctx.font = (bold ? 'bold ' : '') + size + 'px system-ui, sans-serif';
    ctx.fillText(String(value), x, y, maxWidth);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f3f0e5';
  ctx.fillRect(0, 0, 800, 850);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 800, 13);

  text('ポケ婚  /  種族値プロフィール', 48, 71, 27, accent, true);
  text(profile.nickname || 'トレーナー', 48, 129, 31, ink, true);
  ctx.fillStyle = ink;
  ctx.fillRect(48, 158, 704, 125);
  text('近いポケモン', 72, 198, 21, '#c8eadf');
  text(profile.pokemon, 72, 253, 45, '#ffffff', true, 656);

  text('種族値', 48, 334, 25, accent, true);
  const visibleStats = hideFinances ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5];
  const columns = hideFinances ? 2 : 3;
  const gap = 12;
  const tileWidth = (704 - gap * (columns - 1)) / columns;
  for (const [position, index] of visibleStats.entries()) {
    const x = 48 + (position % columns) * (tileWidth + gap);
    const y = 352 + Math.floor(position / columns) * 104;
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(x, y, tileWidth, 92);
    text(labels[index] + '  ' + statNames[index], x + 14, y + 29, 19, accent, true);
    text(profile.stats[index], x + 14, y + 75, 39, ink, true);
  }

  if (!hideFinances) {
    text('合計 ' + profile.total, 48, 610, 29, accent, true);
    text('特性', 48, 668, 23, accent, true);
    text(profile.abilities.join('  ／  '), 48, 715, 28, ink, true, 704);
  }

  ctx.fillStyle = '#c2cfc3';
  ctx.fillRect(48, 775, 704, 1);
  text('#ポケ婚種族値診断', 48, 817, 22, accent);
}

function shareText() {
  const hidden = get('hide-finances').checked;
  const fields = labels.filter((_, index) => !hidden || index < 4)
    .map((label, index) => label + result.stats[index]).join(' ');
  const lines = ['【ポケ婚 種族値診断】', result.pokemon, fields];
  if (!hidden) lines.push('合計 ' + result.total, result.abilities.join(' ／ '));
  lines.push('#ポケ婚種族値診断');
  return lines.join('\n');
}

function updateShareLink() {
  const url = new URL('https://twitter.com/intent/tweet');
  url.searchParams.set('text', shareText());
  if (location.protocol === 'https:') url.searchParams.set('url', location.origin + location.pathname);
  get('share').href = url;
  get('copy-fallback').hidden = true;
  get('copy-fallback').value = '';
  get('feedback').textContent = '';
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const formData = new FormData(form);
  const profile = Object.fromEntries(formData);
  for (const key of ['height','age','beauty','communication','assets','salary']) {
    profile[key] = Number(profile[key]);
  }
  profile.hobbies = formData.getAll('hobby');
  result = diagnose(profile);
  get('result-name').textContent = result.nickname || 'トレーナー';
  get('pokemon-name').textContent = result.pokemon;
  get('stats').replaceChildren(...[...labels, '合計'].map((label, index) => {
    const group = document.createElement('div');
    const title = document.createElement('dt');
    const number = document.createElement('dd');
    title.textContent = label;
    number.textContent = result.stats[index] ?? result.total;
    group.append(title, number);
    return group;
  }));
  get('abilities').textContent = result.abilities.join(' ／ ');
  drawCard(context, false);
  updateShareLink();
  form.hidden = true;
  resultPanel.hidden = false;
  resultPanel.focus();
});

get('hide-finances').addEventListener('change', updateShareLink);
get('edit').addEventListener('click', () => {
  resultPanel.hidden = true;
  form.hidden = false;
  form.elements.nickname.focus();
});
get('download').addEventListener('click', () => {
  const image = document.createElement('canvas');
  image.width = canvas.width;
  image.height = canvas.height;
  drawProfileSheet(image.getContext('2d'), result, get('hide-finances').checked);
  const link = document.createElement('a');
  link.href = image.toDataURL('image/png');
  link.download = 'pokekon-result.png';
  link.click();
});
get('copy').addEventListener('click', async () => {
  const message = shareText();
  try {
    await navigator.clipboard.writeText(message);
    get('feedback').textContent = '投稿文をコピーしました。';
  } catch {
    const fallback = get('copy-fallback');
    fallback.hidden = false;
    fallback.value = message;
    fallback.focus();
    fallback.select();
    get('feedback').textContent = '選択された投稿文をコピーしてください。';
  }
});
