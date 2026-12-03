import { useEffect, useRef, useState } from 'react';

/** A small built-in emoji picker (no external service, works offline). */
const GROUPS = [
  { name: 'Smileys', icon: '😀', emojis: '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😎 🤓 🧐 🤔 🤨 😐 😏 😌 😴 🥳 😮 😲 🥺 😢 😭 😤 😡 🤯 😱 🥶 🫠 🙃 🤗 🤭 🫡 😬 🙄 😮‍💨'.split(' ') },
  { name: 'Gestures', icon: '👍', emojis: '👍 👎 👏 🙌 👐 🤝 🙏 💪 👋 🤙 👌 🤌 ✌️ 🤞 🫶 👊 ✊ 🤘 👉 👈 👆 👇 ☝️ ✍️ 💅 🧠 👀 🫵 🤷 🙋 🙇 🧑‍💻 👨‍💻 👩‍💻'.split(' ') },
  { name: 'Dev & tech', icon: '💻', emojis: '💻 🖥️ ⌨️ 🖱️ 📱 🔌 🔋 💾 💿 🧑‍💻 🐛 🐞 🔧 🛠️ ⚙️ 🔩 🧪 🧬 🔬 📡 🛰️ 🤖 👾 🎮 🕹️ 🔒 🔓 🔑 🛡️ 🧩 📦 🗂️ 📁 📊 📈 📉 🗃️ 🧮 🌐 ☁️ 🔗 📝 📌 📎 ✏️ 🖊️'.split(' ') },
  { name: 'Celebrate', icon: '🎉', emojis: '🎉 🎊 🥳 🚀 🔥 ✨ ⭐ 🌟 💫 🏆 🥇 🎯 💯 ✅ 🙌 🍾 🎁 🎈 🏁 📣 📢 💡 ⚡ 💎 👑 🫡 🎓 🧁 ☕ 🍕'.split(' ') },
  { name: 'Hearts', icon: '❤️', emojis: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💖 💗 💓 💞 💕 💘 💝 ❣️ 💔 ❤️‍🔥 🫶'.split(' ') },
  { name: 'Symbols', icon: '✅', emojis: '✅ ☑️ ✔️ ❌ ❎ ⚠️ 🚫 ⛔ ❓ ❗ ‼️ ➡️ ⬅️ ⬆️ ⬇️ ↗️ 🔁 🔄 ➕ ➖ ✖️ ➗ 💲 #️⃣ 🔢 🆕 🆗 🆙 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🇬🇭'.split(' ') },
];

export default function EmojiPicker({ onPick, onClose }) {
  const [group, setGroup] = useState(0);
  const ref = useRef(null);

  // Close on outside click or Escape.
  useEffect(() => {
    const down = (e) => !ref.current?.contains(e.target) && onClose();
    const key = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key, true);
    };
  }, [onClose]);

  return (
    <div className="emoji-picker" ref={ref} role="dialog" aria-label="Emoji picker">
      <div className="emoji-tabs" role="tablist">
        {GROUPS.map((g, i) => (
          <button
            key={g.name}
            type="button"
            role="tab"
            aria-selected={i === group}
            title={g.name}
            className={i === group ? 'active' : ''}
            onClick={() => setGroup(i)}
          >
            {g.icon}
          </button>
        ))}
      </div>
      <div className="emoji-group-name">{GROUPS[group].name}</div>
      <div className="emoji-grid">
        {GROUPS[group].emojis.map((e) => (
          <button key={e} type="button" aria-label={e} onClick={() => onPick(e)}>
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
