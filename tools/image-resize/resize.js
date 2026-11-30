const form = document.querySelector('#resize-form');
const fileInput = document.querySelector('#image-file');
const preview = document.querySelector('#preview');
const thumbnail = document.querySelector('#thumbnail');
const originalSize = document.querySelector('#original-size');
const dimensions = document.querySelector('#dimensions');
const widthInput = document.querySelector('#width');
const heightInput = document.querySelector('#height');
const widthHelp = document.querySelector('#width-help');
const download = document.querySelector('#download');
const status = document.querySelector('#status');
const maxSide = 4096;
let source = null;

function feedback(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

function discardImage() {
  if (source) URL.revokeObjectURL(source.url);
  source = null;
  thumbnail.removeAttribute('src');
  preview.hidden = true;
  dimensions.hidden = true;
  widthInput.disabled = true;
  download.disabled = true;
}

function updateHeight() {
  const width = widthInput.valueAsNumber;
  heightInput.value = widthInput.validity.valid
    ? Math.max(1, Math.round(width * source.image.naturalHeight / source.image.naturalWidth))
    : '';
}

widthInput.addEventListener('input', () => {
  updateHeight();
  feedback('');
});

fileInput.addEventListener('change', async () => {
  discardImage();
  const file = fileInput.files[0];
  if (!file) {
    feedback('');
    return;
  }

  feedback('正在读取图片…');
  const image = new Image();
  const candidate = { image, url: URL.createObjectURL(file) };
  source = candidate;
  image.src = candidate.url;

  try {
    await image.decode();
  } catch {
    if (source !== candidate) return;
    discardImage();
    fileInput.value = '';
    feedback('无法读取此图片，请选择有效的 PNG、JPG 或 WebP。', true);
    return;
  }
  if (source !== candidate) return;

  const { naturalWidth, naturalHeight } = image;
  const maxWidth = Math.min(maxSide, Math.floor(maxSide * naturalWidth / naturalHeight));
  if (maxWidth < 1) {
    discardImage();
    fileInput.value = '';
    feedback('图片过窄，无法按原比例缩放。请选择另一张图片。', true);
    return;
  }

  thumbnail.src = candidate.url;
  originalSize.textContent = '原图 ' + naturalWidth + ' × ' + naturalHeight + ' 像素';
  preview.hidden = false;
  dimensions.hidden = false;
  widthInput.disabled = false;
  widthInput.max = maxWidth;
  widthInput.value = Math.min(maxWidth, naturalWidth);
  widthHelp.textContent = '可设为 1–' + maxWidth + ' 像素。高度会按比例计算。';
  updateHeight();
  download.disabled = false;
  feedback('');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!source || download.disabled) return;

  const current = source;
  download.disabled = true;
  feedback('正在生成 PNG…');

  try {
    const output = document.createElement('canvas');
    output.width = widthInput.valueAsNumber;
    output.height = Number(heightInput.value);
    const context = output.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(current.image, 0, 0, output.width, output.height);

    const blob = await new Promise((resolve) => output.toBlob(resolve, 'image/png'));
    if (source !== current) return;
    if (!blob) throw new Error('Empty PNG');

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'image-' + output.width + 'x' + output.height + '.png';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    feedback('已开始下载 ' + output.width + ' × ' + output.height + ' 像素的 PNG。');
  } catch {
    if (source === current) feedback('无法导出图片，请尝试更小的尺寸。', true);
  } finally {
    if (source === current) download.disabled = false;
  }
});

window.addEventListener('pagehide', () => {
  discardImage();
  form.reset();
  feedback('');
});
