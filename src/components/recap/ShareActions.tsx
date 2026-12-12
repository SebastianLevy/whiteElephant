import { useState } from 'react';
import { recapText } from '../../engine/stats';
import type { GameState } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { COPY } from '../../lib/copy';
import { copyText, downloadJson, shareOrCopy } from '../../lib/share';
import { useStore } from '../../store/gameStore';
import { Button } from '../common/Button';
import { useToast } from '../common/Toast';
import { backupFilename } from './recapFormat';
import styles from './ShareActions.module.css';

export interface ShareActionsProps {
  state: GameState;
  /** Short date for the summary's first line ("Dec 18"). */
  dateLabel: string;
  /** Epoch ms of the game, for the backup filename. */
  playedAt: number;
}

function canShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

/**
 * Recap sharing (§5.7): "Copy summary" (P0) copies `recapText` and confirms with a toast; "Share"
 * appears only where the Web Share API exists; "Download game (JSON)" saves the full backup.
 * Feedback is both a toast and a polite announcement (toasts aren't announced).
 */
export function ShareActions({ state, dateLabel, playedAt }: ShareActionsProps) {
  const store = useStore();
  const toast = useToast();
  const announce = useAnnounce();
  const [busy, setBusy] = useState(false);
  const shareable = canShare();

  const tell = (message: string) => {
    toast.show({ message });
    announce(message);
  };

  const onCopy = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await copyText(recapText(state, dateLabel));
      tell(ok ? COPY.copiedSummary : COPY.copyFailed);
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const title = state.title || COPY.appName;
      const result = await shareOrCopy({ title, text: recapText(state, dateLabel) });
      // 'shared' needs no comment, and 'failed' is usually the share sheet being dismissed: stay quiet.
      if (result === 'copied') tell(COPY.copiedSummary);
    } finally {
      setBusy(false);
    }
  };

  const onDownload = () => {
    downloadJson(backupFilename(state.title || COPY.appName, playedAt), store.exportJson());
  };

  return (
    <div className={styles.actions}>
      <Button variant="primary" size="lg" onClick={() => void onCopy()} aria-busy={busy || undefined}>
        Copy summary
      </Button>
      {shareable ? (
        <Button variant="secondary" size="lg" icon="users" onClick={() => void onShare()} aria-busy={busy || undefined}>
          Share
        </Button>
      ) : null}
      <Button variant="ghost" icon="arrow-down" onClick={onDownload}>
        Download game (JSON)
      </Button>
    </div>
  );
}
