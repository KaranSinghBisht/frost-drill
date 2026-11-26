// Plays the recorded walkthrough in place. Without JavaScript the link still opens the file.
import { element } from './dom';

export function connectWalkthrough() {
  const dialog = element<HTMLDialogElement>('walkthrough');
  const video = element<HTMLVideoElement>('walkthrough-video');
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-walkthrough]')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      dialog.showModal();
      // Autoplay can be refused; the visible controls remain usable either way.
      video.play().catch(() => undefined);
    });
  }
  element('walkthrough-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => video.pause());
  // Close on a backdrop click only: the press must start and end outside the dialog's box.
  const outside = (event: MouseEvent) => {
    const box = dialog.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', event => { pressedOutside = event.target === dialog && outside(event); });
  dialog.addEventListener('click', event => { if (pressedOutside && event.target === dialog && outside(event)) dialog.close(); });
}
