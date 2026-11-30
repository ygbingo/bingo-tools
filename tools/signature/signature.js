import { message } from '../../assets/i18n.js';

function initializeSignaturePad() {
  const canvas = document.querySelector('#pad');
  const context = canvas.getContext?.('2d');
  const placeholder = document.querySelector('#placeholder');
  const undoButton = document.querySelector('#undo');
  const clearButton = document.querySelector('#clear');
  const downloadButton = document.querySelector('#download');
  const status = document.querySelector('#status');
  const exportHint = status.textContent;
  const strokes = [];
  let activeStroke = null;
  let exporting = false;

  if (!context) {
    placeholder.hidden = true;
    status.textContent = message('signature.canvasUnavailable');
    return;
  }

  const ink = getComputedStyle(canvas).getPropertyValue('--ink').trim();
  context.fillStyle = ink;
  context.strokeStyle = ink;
  context.lineCap = 'round';
  context.lineJoin = 'round';

  function updateControls() {
    const empty = strokes.length === 0;
    placeholder.hidden = !empty;
    undoButton.disabled = empty || activeStroke !== null;
    clearButton.disabled = undoButton.disabled;
    downloadButton.disabled = undoButton.disabled || exporting;
  }

  function midpoint(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function drawPart(stroke, index) {
    const { points, width } = stroke;
    const point = points[index];
    context.beginPath();

    if (index === 0) {
      context.arc(point.x, point.y, width / 2, 0, 2 * Math.PI);
      context.fill();
      return;
    }

    const previous = points[index - 1];
    const start = midpoint(points[index - 2] ?? previous, previous);
    const end = midpoint(previous, point);
    context.lineWidth = width;
    context.moveTo(start.x, start.y);
    context.quadraticCurveTo(previous.x, previous.y, end.x, end.y);
    context.stroke();
  }

  function drawStrokeEnd({ points, width }) {
    if (points.length < 2) return;

    const point = points[points.length - 1];
    const start = midpoint(points[points.length - 2], point);
    context.beginPath();
    context.lineWidth = width;
    context.moveTo(start.x, start.y);
    context.lineTo(point.x, point.y);
    context.stroke();
  }

  function appendPoint(stroke, event, bounds) {
    const x = (event.clientX - bounds.left) * canvas.width / bounds.width;
    const y = (event.clientY - bounds.top) * canvas.height / bounds.height;
    const previous = stroke.points[stroke.points.length - 1];
    if (previous?.x === x && previous.y === y) return;

    stroke.points.push({ x, y });
    drawPart(stroke, stroke.points.length - 1);
  }

  function redraw() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of strokes) {
      stroke.points.forEach((_, index) => drawPart(stroke, index));
      drawStrokeEnd(stroke);
    }
    updateControls();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (activeStroke || event.button !== 0) return;

    canvas.setPointerCapture(event.pointerId);
    const bounds = canvas.getBoundingClientRect();
    activeStroke = {
      pointerId: event.pointerId,
      points: [],
      width: 3.5 * canvas.width / bounds.width,
    };
    strokes.push(activeStroke);
    appendPoint(activeStroke, event, bounds);
    status.textContent = exportHint;
    updateControls();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (activeStroke?.pointerId !== event.pointerId) return;

    const bounds = canvas.getBoundingClientRect();
    const samples = event.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) {
      appendPoint(activeStroke, sample, bounds);
    }
  });

  function finishStroke(event) {
    if (activeStroke?.pointerId !== event.pointerId) return;

    if (event.type === 'pointerup') {
      appendPoint(activeStroke, event, canvas.getBoundingClientRect());
    }
    drawStrokeEnd(activeStroke);
    activeStroke = null;
    updateControls();
  }

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);
  canvas.addEventListener('lostpointercapture', finishStroke);

  undoButton.addEventListener('click', () => {
    strokes.pop();
    redraw();
    status.textContent = message('signature.undone');
  });

  clearButton.addEventListener('click', () => {
    strokes.length = 0;
    redraw();
    status.textContent = message('signature.cleared');
  });

  function cropSignature() {
    const { width, height } = canvas;
    const { data } = context.getImageData(0, 0, width, height);
    let left = width;
    let right = -1;
    let top = height;
    let bottom = -1;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3] === 0) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = y;
      }
    }

    if (right < 0) return null;

    const inkWidth = right - left + 1;
    const inkHeight = bottom - top + 1;
    const padding = 16;
    const cropped = document.createElement('canvas');
    cropped.width = inkWidth + 2 * padding;
    cropped.height = inkHeight + 2 * padding;
    cropped.getContext('2d').drawImage(
      canvas, left, top, inkWidth, inkHeight, padding, padding, inkWidth, inkHeight,
    );
    return cropped;
  }

  downloadButton.addEventListener('click', async () => {
    exporting = true;
    updateControls();

    try {
      const cropped = cropSignature();
      const blob = cropped && await new Promise((resolve) => cropped.toBlob(resolve, 'image/png'));
      if (!blob) {
        status.textContent = message('signature.emptyPng');
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'signature.png';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      status.textContent = message('signature.saved');
    } catch {
      status.textContent = message('signature.exportError');
    } finally {
      exporting = false;
      updateControls();
    }
  });
}

initializeSignaturePad();
