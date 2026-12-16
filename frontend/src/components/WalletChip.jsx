import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Coins } from 'lucide-react';
import { getWallet } from '../services/platformService';

export default function WalletChip() {
  const [wallet, setWallet] = useState(null);

  useEffect(() => {
    let cancelled = false;
    function load() {
      getWallet()
        .then((d) => {
          if (!cancelled) setWallet(d.wallet);
        })
        .catch(() => {});
    }
    load();
    window.addEventListener('adcraft:wallet', load);
    return () => {
      cancelled = true;
      window.removeEventListener('adcraft:wallet', load);
    };
  }, []);

  const label = wallet ? `${wallet.available} Credits` : 'Credits';

  return (
    <Link
      to="/credits"
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--borderline)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--recessed)]"
      aria-label={label}
    >
      <Coins className="h-3.5 w-3.5 text-[var(--coin)]" aria-hidden />
      <span>{label}</span>
    </Link>
  );
}
