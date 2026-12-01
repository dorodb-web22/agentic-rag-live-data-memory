import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { AuthUser } from './auth';
import {
  MAX_CONVERSATION_TITLE_LENGTH,
  groupConversationsByDate,
  type SavedConversation,
} from './chatStorage';
import DeleteChatDialog from './DeleteChatDialog';

export type HealthState = 'online' | 'offline' | 'checking';

type Props = {
  id?: string;
  width?: number;
  user: AuthUser;
  conversations: SavedConversation[];
  activeThreadId: string | null;
  activeView: 'home' | 'chat';
  health: HealthState;
  connectedIntegrationsCount?: number;
  needsReauthCount?: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onHome: () => void;
  onNewChat: () => void;
  onSelect: (threadId: string) => void;
  onRename?: (threadId: string, title: string) => Promise<void> | void;
  onDelete: (threadId: string) => Promise<void> | void;
  onOpenIntegrations: () => void;
  onOpenSettings: () => void;
};

const HEALTH_LABEL: Record<HealthState, string> = {
  online: 'Connected',
  offline: 'Offline',
  checking: 'Checking…',
};

const MENU_ESTIMATED_WIDTH = 148;
const MENU_ESTIMATED_HEIGHT = 84;
const VIEWPORT_MARGIN = 8;

const SUPPORTS_FOCUS_GROUP =
  typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;

type MenuPosition = {
  top: number;
  left: number;
};

function computeMenuPosition(triggerEl: HTMLElement): MenuPosition {
  const rect = triggerEl.getBoundingClientRect();
  const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800;

  let top = rect.bottom + 4;
  if (top + MENU_ESTIMATED_HEIGHT > vh - VIEWPORT_MARGIN && rect.top > MENU_ESTIMATED_HEIGHT + VIEWPORT_MARGIN) {
    top = rect.top - MENU_ESTIMATED_HEIGHT - 4;
  }

  const preferredLeft = rect.right - MENU_ESTIMATED_WIDTH;
  const left = Math.min(
    Math.max(VIEWPORT_MARGIN, preferredLeft),
    Math.max(VIEWPORT_MARGIN, vw - MENU_ESTIMATED_WIDTH - VIEWPORT_MARGIN),
  );

  return { top: Math.round(top), left: Math.round(left) };
}

export default function Sidebar({
  id,
  width,
  user,
  conversations,
  activeThreadId,
  activeView,
  health,
  connectedIntegrationsCount = 0,
  needsReauthCount = 0,
  collapsed,
  onToggleCollapsed,
  onHome,
  onNewChat,
  onSelect,
  onRename,
  onDelete,
  onOpenIntegrations,
  onOpenSettings,
}: Props) {
  const [avatarError, setAvatarError] = useState(false);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const [focusFirstMenuItem, setFocusFirstMenuItem] = useState(false);

  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  const [pendingDeleteConv, setPendingDeleteConv] = useState<SavedConversation | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const historyRef = useRef<HTMLDivElement>(null);
  const menuPopupRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAvatarError(false);
  }, [user.picture]);

  const closeMenu = useCallback((restoreFocusToKey?: string | null) => {
    setOpenMenuKey(null);
    setMenuPos(null);
    setFocusFirstMenuItem(false);
    if (restoreFocusToKey) {
      const btn = triggerRefs.current.get(restoreFocusToKey);
      btn?.focus();
    }
  }, []);

  useEffect(() => {
    if (collapsed && openMenuKey) {
      closeMenu();
    }
  }, [collapsed, openMenuKey, closeMenu]);

  useEffect(() => {
    if (!openMenuKey) return;

    if (focusFirstMenuItem) {
      const firstBtn = menuPopupRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
      firstBtn?.focus({ preventScroll: true });
    }

    const onPointerDown = (event: PointerEvent | MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuPopupRef.current?.contains(target)) return;
      const activeTrigger = triggerRefs.current.get(openMenuKey);
      if (activeTrigger?.contains(target)) return;
      closeMenu();
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuPopupRef.current?.contains(target)) return;
      const activeTrigger = triggerRefs.current.get(openMenuKey);
      if (activeTrigger?.contains(target)) return;
      closeMenu();
    };

    const onViewportChange = () => {
      closeMenu();
    };

    const historyEl = historyRef.current;
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusin', onFocusIn);
    window.addEventListener('resize', onViewportChange);
    historyEl?.addEventListener('scroll', onViewportChange, { passive: true });

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('resize', onViewportChange);
      historyEl?.removeEventListener('scroll', onViewportChange);
    };
  }, [openMenuKey, focusFirstMenuItem, closeMenu]);

  useEffect(() => {
    if (!editingThreadId) return;
    const input = renameInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [editingThreadId]);

  function openMenuFor(key: string, triggerEl: HTMLButtonElement, viaKeyboard: boolean) {
    setMenuPos(computeMenuPosition(triggerEl));
    setFocusFirstMenuItem(viaKeyboard);
    setOpenMenuKey(key);
  }

  function handleTriggerClick(key: string, event: ReactMouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    const viaKeyboard = event.detail === 0;
    if (openMenuKey === key) {
      closeMenu();
    } else {
      openMenuFor(key, event.currentTarget, viaKeyboard);
    }
  }

  function handleTriggerKeyDown(key: string, event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openMenuFor(key, event.currentTarget, true);
    } else if (event.key === 'Escape' && openMenuKey === key) {
      event.preventDefault();
      closeMenu(key);
    }
  }

  function handleMenuKeyDown(key: string, event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(key);
      return;
    }

    if (event.key === 'Tab') {
      closeMenu();
      return;
    }

    if (!SUPPORTS_FOCUS_GROUP && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const items = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
      );
      if (items.length === 0) return;
      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      let nextIdx = 0;
      if (event.key === 'Home') {
        nextIdx = 0;
      } else if (event.key === 'End') {
        nextIdx = items.length - 1;
      } else if (currentIdx < 0) {
        nextIdx = event.key === 'ArrowUp' ? items.length - 1 : 0;
      } else {
        nextIdx = (currentIdx + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      }
      event.preventDefault();
      items[nextIdx]?.focus({ preventScroll: true });
    }
  }

  function startRename(conv: SavedConversation) {
    closeMenu();
    if (!conv.threadId) return;
    setEditingThreadId(conv.threadId);
    setDraftTitle(conv.title);
    setRenameError(null);
  }

  function cancelRename() {
    if (renameBusy) return;
    const prevKey = editingThreadId;
    setEditingThreadId(null);
    setDraftTitle('');
    setRenameError(null);
    if (prevKey) {
      requestAnimationFrame(() => {
        triggerRefs.current.get(prevKey)?.focus();
      });
    }
  }

  async function submitRename(event: FormEvent<HTMLFormElement>, conv: SavedConversation) {
    event.preventDefault();
    if (!conv.threadId || renameBusy) return;

    const cleaned = draftTitle.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      setRenameError('Chat title cannot be empty.');
      return;
    }

    if (!onRename) {
      setEditingThreadId(null);
      setDraftTitle('');
      setRenameError(null);
      return;
    }

    setRenameBusy(true);
    setRenameError(null);
    try {
      await onRename(conv.threadId, cleaned);
      setEditingThreadId(null);
      setDraftTitle('');
    } catch (cause) {
      setRenameError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Could not rename chat. Please try again.',
      );
    } finally {
      setRenameBusy(false);
    }
  }

  function promptDelete(conv: SavedConversation) {
    closeMenu();
    if (!conv.threadId) return;
    setDeleteError(null);
    setPendingDeleteConv(conv);
  }

  async function confirmDelete() {
    if (!pendingDeleteConv?.threadId || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await onDelete(pendingDeleteConv.threadId);
      setPendingDeleteConv(null);
    } catch (cause) {
      setDeleteError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Could not delete chat. Please try again.',
      );
    } finally {
      setDeleteBusy(false);
    }
  }

  function cancelDelete() {
    if (deleteBusy) return;
    const prevKey = pendingDeleteConv?.threadId ?? null;
    setPendingDeleteConv(null);
    setDeleteError(null);
    if (prevKey) {
      requestAnimationFrame(() => {
        triggerRefs.current.get(prevKey)?.focus();
      });
    }
  }

  const groups = groupConversationsByDate(conversations);
  const initial = (user.name || user.email || '?').trim().slice(0, 1).toUpperCase();
  const showPicture = Boolean(user.picture) && !avatarError;

  return (
    <aside
      id={id}
      data-testid="left-sidebar"
      className={`sidebar${collapsed ? ' sidebar--collapsed' : ''}`}
      style={width !== undefined && !collapsed ? { width: `${width}px` } : undefined}
      aria-label="Primary navigation"
    >
      <div className="sidebar-profile">
        {showPicture ? (
          <img
            className="avatar avatar--img"
            src={user.picture!}
            alt={user.name}
            referrerPolicy="no-referrer"
            onError={() => setAvatarError(true)}
            data-testid="user-avatar-img"
          />
        ) : (
          <span className="avatar" aria-hidden="true" data-testid="user-avatar-fallback">
            {initial}
          </span>
        )}
        <div className="profile-meta">
          <span className="profile-name" title={user.name}>
            {user.name}
          </span>
          <span className="profile-email" title={user.email}>
            {user.email}
          </span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleCollapsed}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
        >
          «
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Main">
        <button
          type="button"
          className={`nav-item${activeView === 'home' ? ' nav-item--active' : ''}`}
          onClick={onHome}
        >
          <span>Home</span>
          <span className="nav-glyph" aria-hidden="true">⌂</span>
        </button>
        <button type="button" className="nav-item" onClick={onNewChat}>
          <span>New chat</span>
          <span className="nav-glyph" aria-hidden="true">＋</span>
        </button>
        <button
          type="button"
          className="nav-item"
          onClick={onOpenIntegrations}
          data-testid="sidebar-integrations-btn"
        >
          <span>Integrations</span>
          {needsReauthCount > 0 ? (
            <span className="chip-tag chip-tag--warn">Reconnect</span>
          ) : connectedIntegrationsCount > 0 ? (
            <span className="badge">{connectedIntegrationsCount}</span>
          ) : (
            <span className="nav-glyph" aria-hidden="true">⇄</span>
          )}
        </button>
      </nav>

      <div ref={historyRef} className="sidebar-history" aria-label="Saved chats">
        {conversations.length === 0 ? (
          <p className="history-empty">
            Your chats are saved to your account automatically, so you can pick up on any device.
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.label} className="history-group">
              <h3 className="history-group-label">{group.label}</h3>
              <ul className="history-list">
                {group.items.map((conv) => {
                  const key = conv.threadId ?? conv.id;
                  const triggerId = `chat-options-trigger-${key}`;
                  const isActive =
                    activeView === 'chat' &&
                    Boolean(activeThreadId) &&
                    conv.threadId === activeThreadId;
                  const isEditing = Boolean(conv.threadId) && editingThreadId === conv.threadId;
                  const isMenuOpen = openMenuKey === key;

                  return (
                    <li
                      key={key}
                      className={`history-row${isActive ? ' history-row--active' : ''}${
                        isEditing ? ' history-row--editing' : ''
                      }`}
                      data-testid="history-item"
                    >
                      {isEditing ? (
                        <form
                          className="history-rename-form"
                          onSubmit={(event) => void submitRename(event, conv)}
                          data-testid={`rename-form-${key}`}
                        >
                          <input
                            ref={renameInputRef}
                            type="text"
                            className="history-rename-input"
                            aria-label="Edit chat title"
                            value={draftTitle}
                            maxLength={MAX_CONVERSATION_TITLE_LENGTH}
                            disabled={renameBusy}
                            onChange={(event) => {
                              setDraftTitle(event.target.value);
                              if (renameError) setRenameError(null);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') {
                                event.preventDefault();
                                cancelRename();
                              }
                            }}
                          />
                          {renameError && (
                            <p className="history-rename-error" role="alert">
                              {renameError}
                            </p>
                          )}
                          <div className="history-rename-actions">
                            <button
                              type="button"
                              className="btn btn--xs btn--secondary"
                              onClick={cancelRename}
                              disabled={renameBusy}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="btn btn--xs"
                              disabled={renameBusy || !draftTitle.trim()}
                            >
                              {renameBusy ? 'Saving…' : 'Save'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="history-open"
                            onClick={() => {
                              if (conv.threadId) onSelect(conv.threadId);
                            }}
                            title={conv.title}
                            aria-current={isActive ? 'page' : undefined}
                          >
                            {conv.title}
                          </button>
                          {conv.threadId && (
                            <>
                              <button
                                ref={(el) => {
                                  if (el) triggerRefs.current.set(key, el);
                                  else triggerRefs.current.delete(key);
                                }}
                                id={triggerId}
                                type="button"
                                className={`history-menu-btn${
                                  isMenuOpen ? ' history-menu-btn--open' : ''
                                }`}
                                aria-haspopup="menu"
                                aria-expanded={isMenuOpen}
                                aria-label={`Chat options for ${conv.title}`}
                                title="Chat options"
                                data-testid={`chat-menu-trigger-${key}`}
                                onClick={(event) => handleTriggerClick(key, event)}
                                onKeyDown={(event) => handleTriggerKeyDown(key, event)}
                              >
                                <span aria-hidden="true">⋯</span>
                              </button>
                              {isMenuOpen && menuPos && (
                                <div
                                  ref={menuPopupRef}
                                  className="chat-menu-popup"
                                  style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
                                  data-testid={`chat-menu-${key}`}
                                >
                                  <div
                                    {...({
                                      focusgroup: 'menu nomemory',
                                    } as Record<string, string>)}
                                    role={SUPPORTS_FOCUS_GROUP ? undefined : 'menu'}
                                    aria-labelledby={triggerId}
                                    className="chat-menu-items"
                                    onKeyDown={(event) => handleMenuKeyDown(key, event)}
                                    onPointerMove={(event) => {
                                      const item = (event.target as HTMLElement).closest('button');
                                      if (item && !item.disabled) {
                                        item.focus({ preventScroll: true });
                                      }
                                    }}
                                  >
                                    <button
                                      type="button"
                                      role={SUPPORTS_FOCUS_GROUP ? undefined : 'menuitem'}
                                      className="chat-menu-item"
                                      onClick={() => startRename(conv)}
                                    >
                                      Rename
                                    </button>
                                    <button
                                      type="button"
                                      role={SUPPORTS_FOCUS_GROUP ? undefined : 'menuitem'}
                                      className="chat-menu-item chat-menu-item--danger"
                                      onClick={() => promptDelete(conv)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <div className="trust-card" role="status" data-testid="health-status">
          <span className={`health-dot health-dot--${health}`} aria-hidden="true" />
          <div>
            <strong>{HEALTH_LABEL[health]}</strong>
            <span>Read-only data access · answers cite sources</span>
          </div>
        </div>
        <button type="button" className="nav-item nav-item--settings" onClick={onOpenSettings}>
          <span>Settings</span>
          <span className="nav-glyph" aria-hidden="true">⚙</span>
        </button>
      </div>

      <DeleteChatDialog
        open={pendingDeleteConv !== null}
        chatTitle={pendingDeleteConv?.title ?? ''}
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onCancel={cancelDelete}
      />
    </aside>
  );
}
