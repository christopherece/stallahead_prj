import { useEffect, useState } from 'react';

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}
const KEY = 'install-bar-closed';

/** Android and desktop browsers offer this. iPhones don't, so the About page has steps for them. */
export function InstallBar() {
  const [offer, setOffer] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const onOffer = (event: Event) => {
      event.preventDefault();
      if (!localStorage.getItem(KEY)) setOffer(event as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', onOffer);
    return () => window.removeEventListener('beforeinstallprompt', onOffer);
  }, []);
  if (!offer) return null;
  const close = () => {
    localStorage.setItem(KEY, 'yes');
    setOffer(null);
  };
  return (
    <div className="toast" role="note">
      <span>Keep Stall Ahead on your phone. It works without signal.</span>
      <button type="button" className="button button-sign" onClick={() => { void offer.prompt(); close(); }}>Install</button>
      <button type="button" className="button" onClick={close}>Not now</button>
    </div>
  );
}
