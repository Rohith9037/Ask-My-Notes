import {
  ChatBubbleIcon,
  Logo,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SidebarIcon,
  TrashIcon,
} from "./Icons";

export function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onNewChat,
  searchQuery,
  onSearchChange,
  conversations,
  activeChatId,
  onSelectChat,
  onDeleteChat,
  onOpenSettings,
}) {
  return (
    <>
      {mobileOpen && (
        <div
          className="sb-backdrop"
          aria-hidden="true"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`sidebar${collapsed ? " collapsed" : ""}${
          mobileOpen ? " mobile-open" : ""
        }`}
        aria-label="Conversation sidebar"
      >
        <div className="sb-top">
          <div className="sb-brand">
            <Logo size={32} />
            {!collapsed && <span className="sb-title">Study Buddy</span>}
          </div>
          <button
            type="button"
            className="sb-icon-btn"
            onClick={onToggleCollapse}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <SidebarIcon size={18} />
          </button>
        </div>

        <button
          type="button"
          className="new-chat-btn"
          onClick={onNewChat}
          title="New Chat"
          aria-label="New Chat"
        >
          <PlusIcon size={17} />
          {!collapsed && <span>New Chat</span>}
        </button>

        {!collapsed && (
          <div className="sb-search">
            <SearchIcon size={14} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search chats..."
              aria-label="Search conversations"
            />
          </div>
        )}

        <div className="sb-history">
          {!collapsed && <span className="sb-section-label">Recent Chats</span>}
          {conversations.length === 0 ? (
            !collapsed && (
              <p className="sb-empty">
                {searchQuery.trim() ? "No matching chats." : "No recent chats yet."}
              </p>
            )
          ) : (
            <ul className="sb-list">
              {conversations.map((chat) => {
                const isActive = chat.id === activeChatId;
                return (
                  <li key={chat.id} className={isActive ? "active" : ""}>
                    <button
                      type="button"
                      className="sb-chat-item"
                      onClick={() => onSelectChat(chat.id)}
                      title={chat.title}
                    >
                      <ChatBubbleIcon size={15} />
                      {!collapsed && (
                        <span className="sb-chat-title">{chat.title}</span>
                      )}
                    </button>
                    {!collapsed && (
                      <button
                        type="button"
                        className="sb-delete-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteChat(chat.id);
                        }}
                        title="Delete chat"
                        aria-label={`Delete ${chat.title}`}
                      >
                        <TrashIcon size={13} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="sb-bottom">
          <button
            type="button"
            className="sb-footer-btn"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
          >
            <SettingsIcon size={17} />
            {!collapsed && <span>Settings</span>}
          </button>

          <div className="sb-profile" title="Student profile">
            <span className="sb-avatar" aria-hidden="true">
              SB
            </span>
            {!collapsed && (
              <div className="sb-profile-info">
                <strong>Student</strong>
                <span>Study Buddy</span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
