import { useEffect, useState } from 'react';

export function useInstall() {
  const [request, setRequest] = useState(null);
  useEffect(() => {
    const available = event => {
      event.preventDefault();
      setRequest(event);
    };
    const installed = () => setRequest(null);
    window.addEventListener('beforeinstallprompt', available);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', available);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  return request && (() => {
    setRequest(null);
    request.prompt().catch(error => console.error('Install prompt failed', error));
  });
}
