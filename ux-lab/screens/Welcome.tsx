import { ArrowRight, ArchiveRestore, Layers, Plus } from 'lucide-react';
import { useLab } from '../components/ui';

export function Welcome() {
  const { s, d, go, open } = useLab();
  const b = s.variant === 'B';
  const resume = !!(d.place || d.days.length || d.frequency || d.duration);
  return (
    <div className={'welcome ' + s.variant}>
      <div className="intro">
        <h1>
          {b ? (
            <>
              Dein Training.
              <br />
              <span>Dein Rhythmus.</span>
            </>
          ) : (
            <>
              Wie möchtest
              <br />
              du starten?
            </>
          )}
        </h1>
        <p>Finde einen Trainingsplan, der zu deinem Alltag passt.</p>
      </div>
      <div className="stack">
        {s.active && (
          <button className="secondary" onClick={() => go('home', s.active!.kind)}>
            Zu meinem Training
          </button>
        )}
        <button className="primary" onClick={() => go(resume ? 'summary' : 'week', 'guided')}>
          {resume ? 'Einrichtung fortsetzen' : 'Plan finden'}
          <ArrowRight size={20} />
        </button>
        <div className="list routes">
          <button className="row" onClick={() => go('templates')}>
            <Layers />
            <span>
              Vorlagen ansehen<small>Mit Aesthetic Torso/Limbs</small>
            </span>
            <ArrowRight />
          </button>
          <button className="row" onClick={() => go('edit', 'free')}>
            <Plus />
            <span>Eigenen Plan erstellen</span>
            <ArrowRight />
          </button>
        </div>
        <button className="link" onClick={() => open('backup')}>
          <ArchiveRestore size={16} />
          Backup laden
        </button>
      </div>
    </div>
  );
}
