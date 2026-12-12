import { COPY } from '../lib/copy';
import { useGame, useStore } from '../store/gameStore';
import { setPrefs, usePrefs, type Prefs } from '../store/prefs';
import { Button } from '../components/common/Button';
import { Icon } from '../components/common/Icon';
import { IconButton } from '../components/common/IconButton';
import { Menu } from '../components/common/Menu';
import type { IconName } from '../components/contracts';
import styles from './Header.module.css';

type ThemeMode = Prefs['themeMode'];

const THEMES: readonly { value: ThemeMode; label: string; icon: IconName }[] = [
  { value: 'system', label: 'System', icon: 'monitor' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
];

export interface HeaderProps {
  /** The routed screen is the start screen: the home link marks itself as the current page. */
  atHome: boolean;
  onOpenSettings: () => void;
}

/**
 * App header (§5.1): the game title as a link home (not a heading: each screen owns its h1), a
 * System / Light / Dark theme menu, and Settings. Below it, when needed, the follower "Take over"
 * banner and the storage warning. Never shown on the TV route.
 */
export function Header({ atHome, onOpenSettings }: HeaderProps) {
  const store = useStore();
  const { state, role, storageWarning } = useGame();
  const { themeMode } = usePrefs();
  const title = state.title || COPY.appName;
  const theme = THEMES.find((t) => t.value === themeMode) ?? THEMES[0];

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <a href="#/" className={styles.home} aria-current={atHome ? 'page' : undefined}>
          <span className={styles.bow} aria-hidden="true">
            <Icon name="bow" size={22} />
          </span>
          <span className={`${styles.title} gift-name truncate`}>{title}</span>
          <span className="visually-hidden">, start screen</span>
        </a>
        <div className={styles.actions}>
          <Menu
            label={`Theme: ${theme?.label ?? 'System'}`}
            icon={theme?.icon ?? 'monitor'}
            items={THEMES.map((t) => ({
              label: t.label,
              checked: t.value === themeMode,
              onSelect: () => setPrefs({ themeMode: t.value }),
            }))}
          />
          <IconButton icon="settings" label="Settings" onClick={onOpenSettings} />
        </div>
      </div>

      {role === 'follower' ? (
        <div className={styles.notice} data-tone="info">
          <p className={styles.noticeText}>
            <Icon name="tv" size={20} />
            <span>{COPY.followerBanner}</span>
          </p>
          <Button variant="secondary" onClick={() => store.takeControl()}>
            {COPY.takeOver}
          </Button>
        </div>
      ) : null}

      {storageWarning ? (
        <div className={styles.notice} data-tone="warn">
          <p className={styles.noticeText}>{storageWarning}</p>
          <Button variant="ghost" icon="settings" onClick={onOpenSettings}>
            Settings
          </Button>
        </div>
      ) : null}
    </header>
  );
}
