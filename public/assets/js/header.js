document.addEventListener("DOMContentLoaded", function () {
  const openChatButtons = document.querySelectorAll(".js-open-chat-box");
  const chatWidget = document.getElementById("chatWidget");
  const chatCloseBtn = document.getElementById("chatCloseBtn");
  const chatMinimizeBtn = document.getElementById("chatMinimizeBtn");
  const chatExpandBtn = document.getElementById("chatExpandBtn");
  const chatBody = document.getElementById("chatWidgetBody");
  const chatForm = document.getElementById("chatForm");
  const chatInput = document.getElementById("chatInput");
  const authData = document.getElementById("villaStayAuthData");

  const isLoggedIn = authData ? authData.dataset.loggedIn === "true" : false;

  const messagesById = new Map();
  let historyRequest = 0;

  function updateUnreadCount(count) {
    const update = (parent, selector, tag) => {
      let badge = parent.querySelector(selector);
      if (!count) { badge?.remove(); return; }
      if (!badge) {
        badge = document.createElement(tag);
        if (tag === "span") badge.className = "support-badge";
        parent.appendChild(badge);
      }
      badge.textContent = count;
    };
    openChatButtons.forEach(button => update(button, ".support-badge", "span"));
    if (chatExpandBtn) update(chatExpandBtn, "em", "em");
  }

  function renderMessage(senderType, message, timeText) {
    if (!chatBody) return;

    const wrapper = document.createElement("div");

    if (senderType === "customer") {
      wrapper.className = "chat-message chat-message--user";
    } else {
      wrapper.className = "chat-message chat-message--admin";
    }

    const bubble = document.createElement("div");
    bubble.className = "chat-bubble";

    if (senderType === "ai") {
      bubble.textContent = "AI VillaStay: " + message;
    } else if (senderType === "admin") {
      bubble.textContent = "Nhân viên VillaStay: " + message;
    } else {
      bubble.textContent = message;
    }

    const time = document.createElement("span");
    time.className = "chat-time";
    time.textContent = timeText || "Vừa xong";

    wrapper.appendChild(bubble);
    wrapper.appendChild(time);

    chatBody.appendChild(wrapper);
    chatBody.scrollTop = chatBody.scrollHeight;
  }

  function renderDefaultGreeting() {
    renderMessage(
      "ai",
      "Xin chào! Mình có thể hỗ trợ bạn tìm villa phù hợp theo số khách, khu vực và ngân sách.",
      "Vừa xong"
    );
  }

  function mergeMessages(messages) {
    for (const msg of messages) messagesById.set(msg.id, msg);
    chatBody.replaceChildren();
    if (!messagesById.size) renderDefaultGreeting();
    for (const msg of [...messagesById.values()].sort((a,b) => a.id-b.id)) {
      const time = msg.created_at ? new Date(msg.created_at).toLocaleString("vi-VN") : "";
      renderMessage(msg.sender_type, msg.message, time);
    }
  }

  async function loadChatHistory() {
    if (!isLoggedIn || !chatBody) return;
    const request = ++historyRequest;

    try {
      const response = await fetch("/chat/messages", {cache:"no-store"});
      const result = await response.json();

      if (request !== historyRequest) return;
      if (!response.ok || !result.success) throw new Error("Không tải được lịch sử chat");
      mergeMessages(result.messages);
      updateUnreadCount(result.unreadCount);
    } catch (error) {
      console.error("Lỗi tải lịch sử chat:", error);
      if (request === historyRequest && !messagesById.size) {
        chatBody.textContent = "Không tải được lịch sử chat. Bạn có thể gửi tin nhắn mới.";
      }
    }
  }

  async function openChatWidget() {
    if (!chatWidget) return;

    chatWidget.classList.add("active");
    chatWidget.classList.remove("minimized");

    await loadChatHistory();

    if (chatInput) {
      setTimeout(function () {
        chatInput.focus();
      }, 100);
    }
  }

  function closeChatWidget() {
    if (!chatWidget) return;

    chatWidget.classList.remove("active");
    chatWidget.classList.remove("minimized");
  }

  function minimizeChatWidget() {
    if (!chatWidget) return;

    chatWidget.classList.add("active");
    chatWidget.classList.add("minimized");
  }

  function openRequireLogin() {
    if (typeof window.openRequireLoginBox === "function") {
      window.openRequireLoginBox();
      return;
    }

    const overlay = document.getElementById("requireLoginOverlay");
    const box = document.getElementById("requireLoginBox");

    if (overlay && box) {
      overlay.classList.add("active");
      box.classList.add("active");
      return;
    }

    alert("Vui lòng đăng nhập để sử dụng hộp thư.");
  }

  openChatButtons.forEach(function (button) {
    button.addEventListener("click", function (event) {
      event.preventDefault();

      if (!isLoggedIn) {
        openRequireLogin();
        return;
      }

      openChatWidget();
    });
  });

  if (chatCloseBtn) {
    chatCloseBtn.addEventListener("click", closeChatWidget);
  }

  if (chatMinimizeBtn) {
    chatMinimizeBtn.addEventListener("click", minimizeChatWidget);
  }

  if (chatExpandBtn) {
    chatExpandBtn.addEventListener("click", openChatWidget);
  }

  if (chatForm && chatInput && chatBody) {
    chatForm.addEventListener("submit", async function (event) {
      event.preventDefault();

      const message = chatInput.value.trim();

      const sendButton = chatForm.querySelector('button[type="submit"]');
      if (!message || sendButton.disabled) return;
      sendButton.disabled = true;

      try {
        const response = await fetch("/chat/send", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: message
          })
        });

        const result = await response.json();

        if (!result.success) {
          alert(result.message || "Không gửi được tin nhắn");
          return;
        }

        if (chatInput.value.trim() === message) chatInput.value = "";
        mergeMessages([
          {id:result.sentId, sender_type:"customer", message},
          {id:result.replyId, sender_type:"ai", message:result.aiReply}
        ]);
        if (chatWidget.classList.contains("active") && !chatWidget.classList.contains("minimized")) loadChatHistory();
      } catch (error) {
        console.error("Lỗi gửi tin nhắn chat:", error);
        alert("Lỗi gửi tin nhắn. Vui lòng thử lại.");
      } finally {
        sendButton.disabled = false;
      }
    });
  }
  // ==========================
// MODAL TÀI KHOẢN + AVATAR
// ==========================

const openAvatarModalBtn = document.getElementById("openAvatarModal");
const avatarModalOverlay = document.getElementById("avatarModalOverlay");
const closeAvatarModalBtn = document.getElementById("closeAvatarModal");
const avatarInput = document.getElementById("avatarInput");
const avatarPreviewImage = document.getElementById("avatarPreviewImage");
const avatarPreviewText = document.getElementById("avatarPreviewText");

const openAccountInfoModalBtn = document.getElementById("openAccountInfoModal");
const accountInfoModalOverlay = document.getElementById("accountInfoModalOverlay");
const closeAccountInfoModalBtn = document.getElementById("closeAccountInfoModal");

function openModal(modal) {
  if (modal) {
    modal.classList.add("active");
  }
}

function closeModal(modal) {
  if (modal) {
    modal.classList.remove("active");
  }
}

if (openAvatarModalBtn) {
  openAvatarModalBtn.addEventListener("click", function (event) {
    event.preventDefault();
    openModal(avatarModalOverlay);
  });
}

if (closeAvatarModalBtn) {
  closeAvatarModalBtn.addEventListener("click", function () {
    closeModal(avatarModalOverlay);
  });
}

if (avatarModalOverlay) {
  avatarModalOverlay.addEventListener("click", function (event) {
    if (event.target === avatarModalOverlay) {
      closeModal(avatarModalOverlay);
    }
  });
}

if (avatarInput && avatarPreviewImage) {
  avatarInput.addEventListener("change", function () {
    const file = this.files[0];

    if (!file) return;

    avatarPreviewImage.src = URL.createObjectURL(file);
    avatarPreviewImage.style.display = "block";

    if (avatarPreviewText) {
      avatarPreviewText.style.display = "none";
    }
  });
}

if (openAccountInfoModalBtn) {
  openAccountInfoModalBtn.addEventListener("click", function (event) {
    event.preventDefault();
    openModal(accountInfoModalOverlay);
  });
}

if (closeAccountInfoModalBtn) {
  closeAccountInfoModalBtn.addEventListener("click", function () {
    closeModal(accountInfoModalOverlay);
  });
}

if (accountInfoModalOverlay) {
  accountInfoModalOverlay.addEventListener("click", function (event) {
    if (event.target === accountInfoModalOverlay) {
      closeModal(accountInfoModalOverlay);
    }
  });
}
});
