const options = document.querySelector('.language-options');
const trigger = options.querySelector('summary');
const menu = options.querySelector('.language-menu');
const surface = options.querySelector('.globe-surface');
const motionSetting = options.querySelector('.globe-motion');
const motionInput = motionSetting.querySelector('input');
const mouseCanHover = matchMedia('(any-hover: hover)');

function setRotationDirection(reverse = !surface.hasAttribute('data-reversed')) {
  if (surface.hasAttribute('data-reversed') === reverse) return;

  const rotation = surface.getAnimations?.().find((animation) => animation.animationName === 'globe-rotation');
  const duration = rotation?.effect.getTiming().duration;
  const elapsed = rotation?.currentTime;
  surface.toggleAttribute('data-reversed', reverse);

  // Mirror the phase so switching direction leaves the same land under the cursor.
  if (typeof elapsed === 'number' && typeof duration === 'number' && duration > 0) {
    rotation.currentTime = (duration - elapsed % duration) % duration;
  }
}

options.addEventListener('pointerenter', (event) => {
  if (event.pointerType === 'mouse') options.open = true;
});

options.addEventListener('pointerleave', (event) => {
  if (event.pointerType === 'mouse' && !menu.contains(document.activeElement)) {
    options.open = false;
  }
});

options.addEventListener('focusout', (event) => {
  if (!options.contains(event.relatedTarget) && !(mouseCanHover.matches && options.matches(':hover'))) {
    options.open = false;
  }
});

trigger.addEventListener('click', (event) => {
  const mouseClick = event.pointerType === 'mouse' ||
    (!event.pointerType && event.detail > 0 && mouseCanHover.matches);
  if (!mouseClick) return;

  event.preventDefault();
  options.open = true;
  setRotationDirection();
});

trigger.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

  event.preventDefault();
  setRotationDirection(event.key === 'ArrowRight');
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !options.open) return;

  if (menu.contains(document.activeElement)) trigger.focus();
  options.open = false;
  event.preventDefault();
});

motionSetting.hidden = false;
motionInput.addEventListener('change', () => {
  surface.toggleAttribute('data-paused', !motionInput.checked);
});
