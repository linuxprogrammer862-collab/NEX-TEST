import { auth, db } from "./firebase-config.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, deleteDoc,
  query, where, onSnapshot, serverTimestamp, orderBy, limit, Timestamp
} from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";
import { signOut } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js";

// ============================================================
// GLOBAL STATE
// ============================================================

let currentChatUser = null;
let myUID = null;
let myUsername = null;
let myProfilePic = null;
let messageListener = null;
let contactsListener = null;
let callActive = false;
let callStartTime = null;
let callTimer = null;

const emojis = [
  '😊', '😂', '😍', '🤔', '😎', '😢', '❤️', '👍', '🔥', '✨',
  '🎉', '🎊', '😴', '😤', '😡', '😳', '😌', '🤐', '😷', '🤒',
  '🤕', '😪', '😵', '🤤', '😲', '😨', '😰', '😥', '😢', '😭',
  '😱', '😖', '😣', '😞', '😓', '😩', '😫', '🥱', '😤', '😡',
  '👋', '👏', '🙌', '👐', '🤝', '🤲', '🤞', '🖖', '🤘', '🤟'
];

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

function showNotif(msg, type = "info", duration = 3000) {
  const container = document.getElementById("notificationContainer");
  if (!container) return;
  
  const notif = document.createElement("div");
  notif.className = `notification ${type}`;
  notif.style.cssText = `
    padding: 12px 20px;
    margin: 10px;
    border-radius: 8px;
    background: ${type === "success" ? "#4CAF50" : type === "error" ? "#f44336" : "#2196F3"};
    color: white;
    font-weight: 500;
    animation: slideInRight 0.3s ease;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
  `;
  notif.textContent = msg;
  container.appendChild(notif);
  
  setTimeout(() => {
    notif.style.animation = "slideOutRight 0.3s ease";
    setTimeout(() => notif.remove(), 300);
  }, duration);
}

function escape(text) {
  const div = document.createElement("div");
  div.textContent = text || "";
  return div.innerHTML;
}

function formatTime(timestamp) {
  const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function formatDate(timestamp) {
  const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function debounce(func, wait) {
  let timeout;
  return function(...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

// ============================================================
// VIEW SWITCHER - Chat list to detail
// ============================================================

function showChatListView() {
  const listView = document.getElementById("chatListView");
  const detailView = document.getElementById("chatDetailView");
  if (listView) listView.style.display = "flex";
  if (detailView) detailView.style.display = "none";
}

function showChatDetailView() {
  const listView = document.getElementById("chatListView");
  const detailView = document.getElementById("chatDetailView");
  if (listView) listView.style.display = "none";
  if (detailView) detailView.style.display = "flex";
}

document.getElementById("backBtn")?.addEventListener("click", () => {
  showChatListView();
  goBack();
});

document.getElementById("profileBtn")?.addEventListener("click", () => {
  window.location.href = "profile-upload.html";
});

// (nav dropdown removed) navigation uses direct links now

// ============================================================
// SEARCH FUNCTIONALITY
// ============================================================

function openSearch() {
  const overlay = document.getElementById("search-overlay");
  const modal = document.getElementById("search-modal");
  if (overlay) overlay.style.display = "flex";
  if (modal) modal.style.display = "flex";
  setTimeout(() => document.getElementById("search-input")?.focus(), 100);
}

function closeSearch() {
  const overlay = document.getElementById("search-overlay");
  const modal = document.getElementById("search-modal");
  if (overlay) overlay.style.display = "none";
  if (modal) modal.style.display = "none";
  document.getElementById("search-input").value = "";
  document.getElementById("search-results").innerHTML = "";
}

async function searchUser(e) {
  if (e) e.preventDefault();
  
  const email = document.getElementById("search-input")?.value.trim().toLowerCase();
  if (!email) {
    showNotif("Enter email address", "error");
    return;
  }

  try {
    const q = query(collection(db, "users"), where("email", "==", email));
    const snap = await getDocs(q);
    
    if (snap.empty) {
      showNotif("User not found", "error");
      document.getElementById("search-results").innerHTML = "<p class='no-results'>No users found</p>";
      return;
    }

    const resultsDiv = document.getElementById("search-results");
    resultsDiv.innerHTML = "";

    snap.forEach(docSnap => {
      const user = docSnap.data();
      if (user.uid === myUID) return;

      const resultItem = document.createElement("div");
      resultItem.className = "search-result-item";
      resultItem.style.cssText = `
        padding: 12px;
        border: 1px solid #333;
        border-radius: 12px;
        margin: 8px 0;
        cursor: pointer;
        background: #222;
        color: #fff;
        transition: all 0.2s;
      `;
      resultItem.innerHTML = `
        <div style="display: flex; align-items: center; gap: 12px;">
          <img src="${user.profilePicUrl || '👤'}" alt="" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover;">
          <div>
            <h4 style="margin: 0; color: #00ff66;">${escape(user.name || user.email)}</h4>
            <p style="margin: 4px 0; color: #888; font-size: 12px;">${escape(user.email)}</p>
            <p style="margin: 0; font-size: 11px; color: ${user.online ? '#4CAF50' : '#666'};">${user.online ? '🟢 Online' : '⚫ Offline'}</p>
          </div>
        </div>
      `;
      resultItem.addEventListener("click", () => {
        openChat(user.uid, user.name || user.email, user.profilePicUrl || "");
        closeSearch();
        showChatDetailView();
        showNotif("✓ Chat opened", "success");
      });
      resultItem.addEventListener("mouseover", () => {
        resultItem.style.background = "#00ff66";
        resultItem.style.borderColor = "#00ff66";
        resultItem.style.color = "#000";
      });
      resultItem.addEventListener("mouseout", () => {
        resultItem.style.background = "#222";
        resultItem.style.borderColor = "#333";
        resultItem.style.color = "#fff";
      });
      resultsDiv.appendChild(resultItem);
    });
  } catch (err) {
    showNotif("Error: " + err.message, "error");
  }
}

document.getElementById("search-btn-header")?.addEventListener("click", openSearch);
document.getElementById("close-search-btn")?.addEventListener("click", closeSearch);
document.getElementById("search-overlay")?.addEventListener("click", closeSearch);
document.getElementById("search-submit-btn")?.addEventListener("click", searchUser);
document.getElementById("search-input")?.addEventListener("keypress", (e) => {
  if (e.key === "Enter") searchUser(e);
});

// ============================================================
// BACK BUTTON & CHAT NAVIGATION
// ============================================================

function goBack() {
  currentChatUser = null;
  const messages = document.getElementById("messages-area");
  if (messages) {
    messages.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">💬</div>
        <p>Select a chat to start messaging</p>
        <p class="empty-hint">Search for users or select from contacts</p>
      </div>
    `;
  }
  document.getElementById("chatName").textContent = "Select a chat";
  document.getElementById("chatProfilePic").src = "";
  document.getElementById("statusText").textContent = "Offline";
  if (messageListener) messageListener();
}

document.getElementById("backBtn")?.addEventListener("click", goBack);

// ============================================================
// EMOJI PICKER
// ============================================================

function initializeEmojiPicker() {
  const emojiGrid = document.getElementById("emoji-grid");
  if (emojiGrid) {
    emojiGrid.innerHTML = emojis.map(e => 
      `<button type="button" class="emoji-item" data-emoji="${e}" style="background: none; border: 1px solid #ddd; font-size: 20px; cursor: pointer; padding: 8px; border-radius: 6px; transition: all 0.2s">${e}</button>`
    ).join("");

    emojiGrid.addEventListener("click", (e) => {
      if (e.target.classList.contains("emoji-item")) {
        const emoji = e.target.getAttribute("data-emoji");
        const input = document.getElementById("message-input");
        input.value += emoji;
        input.focus();
      }
    });
  }
}

function toggleEmojiPicker() {
  const picker = document.getElementById("emoji-picker");
  if (picker) {
    picker.style.display = picker.style.display === "none" ? "block" : "none";
  }
}

document.getElementById("emoji-btn")?.addEventListener("click", (e) => {
  e.preventDefault();
  toggleEmojiPicker();
});

document.getElementById("close-emoji-btn")?.addEventListener("click", () => {
  document.getElementById("emoji-picker").style.display = "none";
});


// ============================================================
// MESSAGE SENDING & RECEIVING
// ============================================================

async function sendMessage(e) {
  if (e) e.preventDefault();
  
  if (!currentChatUser) {
    showNotif("Select a chat first", "error");
    return;
  }

  const messageText = document.getElementById("message-input");
  const text = messageText?.value.trim();
  
  if (!text) {
    showNotif("Message cannot be empty", "error");
    return;
  }

  try {
    await addDoc(collection(db, "messages"), {
      from: myUID,
      to: currentChatUser,
      text: text,
      time: serverTimestamp(),
      read: false,
      type: "text",
      edited: false,
      reactions: []
    });

    messageText.value = "";
    showNotif("✓ Message sent", "success", 1500);
    document.getElementById("emoji-picker").style.display = "none";
  } catch (err) {
    showNotif("Error sending message: " + err.message, "error");
  }
}

function loadMessages() {
  if (!currentChatUser) return;
  
  if (messageListener) messageListener();
  
  const messagesDiv = document.getElementById("messages-area");
  if (!messagesDiv) return;
  
  messagesDiv.innerHTML = "<p style='text-align: center; color: #888; padding: 20px;'>Loading messages...</p>";

  const q = query(
    collection(db, "messages"),
    orderBy("time", "asc"),
    limit(100)
  );
  
  messageListener = onSnapshot(q, (snap) => {
    messagesDiv.innerHTML = "";
    
    const relevantMessages = snap.docs.filter(docSnap => {
      const m = docSnap.data();
      return (
        (m.from === myUID && m.to === currentChatUser) ||
        (m.from === currentChatUser && m.to === myUID)
      );
    });

    if (relevantMessages.length === 0) {
      messagesDiv.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">💭</div>
          <p>No messages yet</p>
          <p class="empty-hint">Start the conversation!</p>
        </div>
      `;
      return;
    }

    relevantMessages.forEach(docSnap => {
      const m = docSnap.data();
      const isOwn = m.from === myUID;
      
      const div = document.createElement("div");
      div.className = `message-wrapper ${isOwn ? "sent" : "received"}`;
      div.style.cssText = `
        display: flex;
        justify-content: ${isOwn ? "flex-end" : "flex-start"};
        margin: 8px 0;
        padding: 0 12px;
      `;
      
      const msgDate = m.time?.toDate?.() || new Date();
      const time = formatTime(msgDate);
      
      const bubble = document.createElement("div");
      bubble.className = "message-bubble";
      bubble.style.cssText = `
        background: ${isOwn ? "#00ff66" : "#222"};
        color: ${isOwn ? "#000" : "#fff"};
        padding: 10px 14px;
        border-radius: 12px;
        max-width: 70%;
        word-wrap: break-word;
        transition: all 0.2s;
      `;
      
      const content = document.createElement("p");
      content.style.margin = "0";
      content.textContent = m.text;
      
      const timeSpan = document.createElement("div");
      timeSpan.style.cssText = `font-size: 11px; margin-top: 4px; opacity: 0.7;`;
      timeSpan.textContent = time + (m.edited ? " (edited)" : "");
      
      bubble.appendChild(content);
      bubble.appendChild(timeSpan);
      
      bubble.addEventListener("mouseenter", () => {
        bubble.style.transform = "scale(1.02)";
      });
      bubble.addEventListener("mouseleave", () => {
        bubble.style.transform = "scale(1)";
      });
      
      div.appendChild(bubble);
      messagesDiv.appendChild(div);
      
      // Mark as read
      if (!isOwn && !m.read) {
        updateDoc(docSnap.ref, { read: true }).catch(() => {});
      }
    });
    
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  }, (err) => {
    showNotif("Error loading messages: " + err.message, "error");
  });
}

document.getElementById("message-form")?.addEventListener("submit", sendMessage);

// ============================================================
// CONTACTS & USER MANAGEMENT
// ============================================================

async function loadContacts() {
  const user = auth.currentUser;
  if (!user) return;

  const contactList = document.getElementById("contactList");
  if (!contactList) return;

  contactList.innerHTML = "";

  try {
    const usersRef = collection(db, "users");
    const usersSnapshot = await getDocs(usersRef);

    for (const userDoc of usersSnapshot.docs) {
      const userData = userDoc.data();
      if (userData.uid === myUID) continue;

      // Fetch last message from this user
      const messagesRef = collection(
        db,
        `users/${user.uid}/chats/${userDoc.id}/messages`
      );
      const messagesQuery = query(
        messagesRef,
        orderBy("timestamp", "desc"),
        limit(1)
      );
      const messagesSnapshot = await getDocs(messagesQuery);

      let lastMessage = "No messages yet";
      if (messagesSnapshot.docs.length > 0) {
        const lastMsg = messagesSnapshot.docs[0].data();
        lastMessage =
          lastMsg.message?.substring(0, 40) || "No messages yet";
        if (lastMsg.message && lastMsg.message.length > 40) {
          lastMessage += "...";
        }
      }

      if (userData.name && userData.profilePicUrl) {
        const contactItem = document.createElement("div");
        contactItem.className = "chat-list-item";
        contactItem.innerHTML = `
          <img class="chat-avatar" src="${userData.profilePicUrl}" alt="${userData.name}">
          <div class="chat-item-content">
            <div class="chat-item-header">
              <span class="chat-name">${escape(userData.name)}</span>
            </div>
            <small class="chat-preview">${escape(lastMessage)}</small>
          </div>
        `;
        contactItem.style.cursor = "pointer";
        contactItem.onclick = () => {
          openChat(userDoc.id, userData.name, userData.profilePicUrl);
          showChatDetailView();
        };
        contactList.appendChild(contactItem);
      }
    }
  } catch (err) {
    showNotif("Error loading contacts: " + err.message, "error");
  }
}

async function loadStories() {
  const user = auth.currentUser;
  if (!user) return;

  const storiesList = document.getElementById("storiesList");
  if (!storiesList) return;

  storiesList.innerHTML = "";

  try {
    const usersRef = collection(db, "users");
    const usersSnapshot = await getDocs(usersRef);

    usersSnapshot.forEach((userDoc) => {
      const userData = userDoc.data();
      if (userData.uid === myUID) return;

      if (userData.name && userData.profilePicUrl) {
        const storyItem = document.createElement("div");
        storyItem.className = "story-item";
        storyItem.innerHTML = `
          <img src="${userData.profilePicUrl}" alt="${userData.name}" class="story-avatar">
          <span class="story-name">${escape(userData.name)}</span>
        `;
        storyItem.style.cursor = "pointer";
        storyItem.onclick = () => {
          openChat(userDoc.id, userData.name, userData.profilePicUrl);
          showChatDetailView();
        };
        storiesList.appendChild(storyItem);
      }
    });
  } catch (err) {
    showNotif("Error loading stories: " + err.message, "error");
  }
}

// ============================================================
// OPEN CHAT & UPDATE UI
// ============================================================

async function openChat(uid, username, profilePic) {
  currentChatUser = uid;
  
  document.getElementById("chatName").textContent = username;
  document.getElementById("chatProfilePic").src = profilePic || "👤";

  // Update info sidebar
  document.getElementById("infoName").textContent = username;
  document.getElementById("infoPic").src = profilePic || "👤";
  
  try {
    const userDoc = await getDoc(doc(db, "users", uid));
    if (userDoc.exists()) {
      const userData = userDoc.data();
      document.getElementById("infoEmail").textContent = userData.email || "";
      document.getElementById("statusText").textContent = userData.online ? "🟢 Online" : "⚫ Offline";
      document.getElementById("infoStatus").textContent = userData.online ? "🟢 Online" : "⚫ Offline";
    }
  } catch (err) {
    showNotif("Error loading user info", "error");
  }

  loadMessages();
}

// ============================================================
// CHAT OPTIONS MENU
// ============================================================

document.getElementById("menuBtn")?.addEventListener("click", () => {
  const menu = document.getElementById("chatOptionsMenu");
  if (menu) {
    menu.style.display = menu.style.display === "none" ? "block" : "none";
  }
});

document.getElementById("muteBtn")?.addEventListener("click", async () => {
  if (!currentChatUser) return;
  showNotif("🔇 Chat muted", "success");
  document.getElementById("chatOptionsMenu").style.display = "none";
});

document.getElementById("blockBtn")?.addEventListener("click", async () => {
  if (!currentChatUser) return;
  
  try {
    const userRef = doc(db, "users", myUID);
    const userDoc = await getDoc(userRef);
    const blockedUsers = userDoc.data()?.blockedUsers || [];
    
    if (!blockedUsers.includes(currentChatUser)) {
      await updateDoc(userRef, {
        blockedUsers: [...blockedUsers, currentChatUser]
      });
      showNotif("🚫 User blocked", "success");
      goBack();
    } else {
      showNotif("User already blocked", "error");
    }
  } catch (err) {
    showNotif("Error blocking user: " + err.message, "error");
  }
  document.getElementById("chatOptionsMenu").style.display = "none";
});

document.getElementById("deleteBtn")?.addEventListener("click", async () => {
  if (!currentChatUser || !confirm("Delete this chat? Messages will be removed.")) return;
  
  try {
    const q = query(
      collection(db, "messages"),
      where("from", "in", [myUID, currentChatUser])
    );
    const snap = await getDocs(q);
    
    const batch = [];
    snap.forEach(docSnap => {
      const m = docSnap.data();
      if ((m.from === myUID && m.to === currentChatUser) || 
          (m.from === currentChatUser && m.to === myUID)) {
        batch.push(deleteDoc(docSnap.ref));
      }
    });
    
    await Promise.all(batch);
    showNotif("🗑️ Chat deleted", "success");
    goBack();
  } catch (err) {
    showNotif("Error deleting chat: " + err.message, "error");
  }
  document.getElementById("chatOptionsMenu").style.display = "none";
});

document.getElementById("reportBtn")?.addEventListener("click", async () => {
  if (!currentChatUser) return;
  showNotif("⚠️ User reported - our team will review", "success");
  document.getElementById("chatOptionsMenu").style.display = "none";
});

// ============================================================
// CALL FUNCTIONALITY
// ============================================================

function startCall(isVideo = false) {
  if (!currentChatUser) {
    showNotif("Select a chat first", "error");
    return;
  }
  
  callActive = true;
  callStartTime = Date.now();
  
  showNotif(isVideo ? "📹 Video call started" : "📞 Voice call started", "success");
  
  // Start timer
  callTimer = setInterval(() => {
    const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
    const mins = Math.floor(elapsed / 60);
    const secs = elapsed % 60;
    // Update any call timer UI element if it exists
  }, 1000);
}

function endCall() {
  if (callTimer) clearInterval(callTimer);
  callActive = false;
  callStartTime = null;
  showNotif("📞 Call ended", "info");
}

document.getElementById("callBtn")?.addEventListener("click", () => {
  startCall(false);
});

document.getElementById("videoCallBtn")?.addEventListener("click", () => {
  startCall(true);
});

document.getElementById("infoCallBtn")?.addEventListener("click", () => {
  startCall(false);
});

document.getElementById("infoVideoBtn")?.addEventListener("click", () => {
  startCall(true);
});

// ============================================================
// INFO SIDEBAR
// ============================================================

document.getElementById("infoBtn")?.addEventListener("click", () => {
  const sidebar = document.getElementById("infoSidebar");
  if (sidebar && currentChatUser) {
    sidebar.style.display = sidebar.style.display === "none" ? "block" : "none";
  }
});

document.getElementById("closeInfoBtn")?.addEventListener("click", () => {
  document.getElementById("infoSidebar").style.display = "none";
});

document.getElementById("infoBlockBtn")?.addEventListener("click", async () => {
  if (!currentChatUser) return;
  
  try {
    const userRef = doc(db, "users", myUID);
    const userDoc = await getDoc(userRef);
    const blockedUsers = userDoc.data()?.blockedUsers || [];
    
    if (!blockedUsers.includes(currentChatUser)) {
      await updateDoc(userRef, {
        blockedUsers: [...blockedUsers, currentChatUser]
      });
      showNotif("🚫 User blocked", "success");
      goBack();
    }
  } catch (err) {
    showNotif("Error: " + err.message, "error");
  }
});

document.getElementById("infoDeleteBtn")?.addEventListener("click", async () => {
  if (!currentChatUser || !confirm("Delete this chat?")) return;
  
  try {
    const q = query(collection(db, "messages"));
    const snap = await getDocs(q);
    
    const batch = [];
    snap.forEach(docSnap => {
      const m = docSnap.data();
      if ((m.from === myUID && m.to === currentChatUser) || 
          (m.from === currentChatUser && m.to === myUID)) {
        batch.push(deleteDoc(docSnap.ref));
      }
    });
    
    await Promise.all(batch);
    showNotif("Chat deleted", "success");
    goBack();
  } catch (err) {
    showNotif("Error: " + err.message, "error");
  }
});

document.getElementById("infoReportBtn")?.addEventListener("click", () => {
  showNotif("⚠️ User reported", "success");
});

// ============================================================
// SIDEBAR BUTTONS
// ============================================================

document.getElementById("settingsBtn")?.addEventListener("click", () => {
  showNotif("⚙️ Settings - Coming soon!", "info");
});

document.getElementById("profileBtn")?.addEventListener("click", () => {
  window.location.href = "profile-upload.html";
});

// ============================================================
// LOGOUT
// ============================================================

window.logoutUser = async function() {
  try {
    if (myUID) {
      await updateDoc(doc(db, "users", myUID), { online: false });
    }
    await signOut(auth);
    window.location.href = "index.html";
  } catch (err) {
    showNotif("Logout error: " + err.message, "error");
  }
};

document.getElementById("logout-btn")?.addEventListener("click", logoutUser);

// ============================================================
// BOTTOM NAVIGATION
// ============================================================

document.getElementById("nav-messages")?.addEventListener("click", () => {
  showChatListView();
  showNotif("Messages", "info", 800);
});

document.getElementById("nav-reels")?.addEventListener("click", () => {
  window.location.href = "reels.html";
});

document.getElementById("nav-profile")?.addEventListener("click", () => {
  window.location.href = "profile-upload.html";
});

// ============================================================
// ATTACH FILE BUTTON
// ============================================================

document.getElementById("attach-btn")?.addEventListener("click", (e) => {
  e.preventDefault();
  showNotif("📎 File attachment coming soon", "info");
});

// ============================================================
// SETTINGS BUTTON
// ============================================================

document.getElementById("settings-btn-header")?.addEventListener("click", (e) => {
  e.preventDefault();
  // Navigate to settings page or show settings modal
  showNotif("⚙️ Settings coming soon", "info");
});

// ============================================================
// INITIALIZATION
// ============================================================

function initializeApp() {
  // Initialize emoji picker
  initializeEmojiPicker();
  
  // Load contacts and stories on startup
  try {
    loadContacts();
    loadStories();
  } catch (e) {
    // ignore
  }
  
  // Listen for auth changes
  auth.onAuthStateChanged(async (user) => {
    if (user) {
      myUID = user.uid;
      
      try {
        const userDoc = await getDoc(doc(db, "users", myUID));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          myUsername = userData.username || userData.email;
          myProfilePic = userData.profilePic || "";
        }
        
        // Mark as online
        await updateDoc(doc(db, "users", myUID), {
          online: true,
          lastSeen: serverTimestamp()
        });
      } catch (err) {
        showNotif("Error loading profile: " + err.message, "error");
      }
    } else {
      window.location.href = "index.html";
    }
  });
  
  // Cleanup on page unload
  window.addEventListener("beforeunload", async () => {
    if (myUID && messageListener) {
      messageListener();
      if (contactsListener) contactsListener();
      try {
        await updateDoc(doc(db, "users", myUID), {
          online: false,
          lastSeen: serverTimestamp()
        });
      } catch (err) {}
    }
  });
}

// Start app when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}
