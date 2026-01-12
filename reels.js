import { auth, db } from "./firebase-config.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, query, where, onSnapshot, serverTimestamp, orderBy, deleteDoc
} from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";
import { signOut as authSignOut } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js";

// ======= DOM ELEMENTS =======
const uploadReelBtn = document.getElementById("uploadReelBtn");
const backToChatBtn = document.getElementById("backToChat");
const uploadModal = document.getElementById("uploadModal");
const closeUploadBtn = document.getElementById("closeUploadBtn");
const uploadArea = document.getElementById("uploadArea");
const videoInput = document.getElementById("videoInput");
const uploadPreview = document.getElementById("uploadPreview");
const previewVideo = document.getElementById("previewVideo");
const captionInput = document.getElementById("captionInput");
const publicToggle = document.getElementById("publicToggle");
const submitUploadBtn = document.getElementById("submitUploadBtn");
const cancelUploadBtn = document.getElementById("cancelUploadBtn");
const reelsList = document.getElementById("reelsList");
const notificationContainer = document.getElementById("notificationContainer");

// ======= STATE VARIABLES =======
let myUID = null;
let selectedFile = null;

// ======= UTILITY FUNCTIONS =======
function showNotification(message, type = "info") {
  const notif = document.createElement("div");
  notif.className = `notification ${type}`;
  notif.textContent = message;
  notif.style.cssText = `
    padding: 12px 20px;
    margin: 10px;
    border-radius: 8px;
    background: ${type === "success" ? "#4CAF50" : type === "error" ? "#f44336" : "#2196F3"};
    color: white;
    font-size: 14px;
    animation: slideInRight 0.3s ease-out;
  `;
  notificationContainer.appendChild(notif);
  
  setTimeout(() => {
    notif.style.animation = "slideOutRight 0.3s ease-out";
    setTimeout(() => notif.remove(), 300);
  }, 3000);
}

// ======= INITIALIZATION =======
async function initApp() {
  try {
    if (!auth.currentUser) {
      window.location.href = "index.html";
      return;
    }

    myUID = auth.currentUser.uid;
    setupEventListeners();
    loadReels();
  } catch (err) {
    console.error("Init error:", err);
    showNotification("Error initializing app", "error");
  }
}

// ======= EVENT LISTENERS =======
function setupEventListeners() {
  // Navigation
  if (backToChatBtn) {
    backToChatBtn.addEventListener('click', () => {
      window.location.href = "chat.html";
    });
  }

  // Upload modal
  if (uploadReelBtn) {
    uploadReelBtn.addEventListener('click', () => {
      if (uploadModal) uploadModal.style.display = 'flex';
    });
  }

  if (closeUploadBtn) {
    closeUploadBtn.addEventListener('click', () => {
      if (uploadModal) uploadModal.style.display = 'none';
      resetUploadForm();
    });
  }

  if (cancelUploadBtn) {
    cancelUploadBtn.addEventListener('click', () => {
      if (uploadModal) uploadModal.style.display = 'none';
      resetUploadForm();
    });
  }

  // File upload
  if (uploadArea) {
    uploadArea.addEventListener('click', () => {
      videoInput.click();
    });

    uploadArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadArea.style.background = 'rgba(0, 255, 102, 0.2)';
    });

    uploadArea.addEventListener('dragleave', () => {
      uploadArea.style.background = '';
    });

    uploadArea.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadArea.style.background = '';
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        handleFileSelect(files[0]);
      }
    });
  }

  if (videoInput) {
    videoInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleFileSelect(e.target.files[0]);
      }
    });
  }

  // Submit upload
  if (submitUploadBtn) {
    submitUploadBtn.addEventListener('click', uploadReel);
  }
}

// ======= FILE HANDLING =======
function handleFileSelect(file) {
  if (!file.type.startsWith('video/')) {
    showNotification("Please select a video file", "error");
    return;
  }

  if (file.size > 50 * 1024 * 1024) {
    showNotification("Video must be less than 50MB", "error");
    return;
  }

  selectedFile = file;
  const reader = new FileReader();
  
  reader.onload = (e) => {
    if (uploadPreview) uploadPreview.style.display = 'block';
    if (uploadArea) uploadArea.style.display = 'none';
    if (previewVideo) previewVideo.src = e.target.result;
  };

  reader.readAsDataURL(file);
}

function resetUploadForm() {
  selectedFile = null;
  if (videoInput) videoInput.value = '';
  if (uploadPreview) uploadPreview.style.display = 'none';
  if (uploadArea) uploadArea.style.display = 'block';
  if (captionInput) captionInput.value = '';
  if (publicToggle) publicToggle.checked = true;
}

// ======= UPLOAD REEL =======
async function uploadReel() {
  if (!selectedFile) {
    showNotification("Please select a video", "error");
    return;
  }

  try {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const videoData = e.target.result;
      const caption = captionInput.value.trim();
      const isPublic = publicToggle.checked;

      // Get user data
      const userRef = doc(db, "users", myUID);
      const userSnap = await getDoc(userRef);
      const userData = userSnap.data();

      // Add reel to Firestore
      await addDoc(collection(db, "reels"), {
        userId: myUID,
        username: userData.username || auth.currentUser.email,
        userProfilePic: userData.profilePic || "",
        caption: caption,
        video: videoData,
        public: isPublic,
        likes: 0,
        comments: [],
        timestamp: serverTimestamp(),
        createdAt: new Date().toISOString()
      });

      showNotification("✓ Reel uploaded successfully!", "success");
      if (uploadModal) uploadModal.style.display = 'none';
      resetUploadForm();
      loadReels();
    };

    reader.readAsDataURL(selectedFile);
  } catch (err) {
    console.error("Upload error:", err);
    showNotification("Error uploading reel", "error");
  }
}

// ======= LOAD REELS =======
function loadReels() {
  if (!reelsList) return;

  const q = query(
    collection(db, "reels"),
    where("public", "==", true),
    orderBy("timestamp", "desc")
  );

  onSnapshot(q, (snap) => {
    reelsList.innerHTML = "";

    if (snap.empty) {
      reelsList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🎬</div>
          <p>No reels yet. Be the first to upload!</p>
        </div>
      `;
      return;
    }

    snap.forEach(docSnap => {
      const reel = docSnap.data();
      const reelCard = document.createElement("div");
      reelCard.className = "reel-card";
      reelCard.style.cssText = `
        cursor: pointer;
        border-radius: 12px;
        overflow: hidden;
        background: #2a2a2a;
        transition: transform 0.3s;
        position: relative;
        height: 200px;
        display: flex;
        align-items: center;
        justify-content: center;
      `;

      reelCard.innerHTML = `
        <video style="width: 100%; height: 100%; object-fit: cover;" src="${reel.video}" muted></video>
        <div style="position: absolute; bottom: 0; left: 0; right: 0; background: linear-gradient(to top, rgba(0,0,0,0.8), transparent); padding: 12px; color: #fff;">
          <p style="margin: 0; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${reel.caption || 'No caption'}</p>
          <p style="margin: 4px 0 0 0; font-size: 12px; color: #888;">${reel.username}</p>
        </div>
      `;

      reelCard.addEventListener('click', () => viewReel(docSnap.id, reel));
      reelsList.appendChild(reelCard);
    });
  }, (err) => {
    console.error("Load reels error:", err);
  });
}

// ======= VIEW REEL =======
function viewReel(reelId, reel) {
  // Placeholder for viewing full reel
  console.log("Viewing reel:", reelId, reel);
  showNotification("Reel viewer coming soon", "info");
}

// ======= START APP =======
auth.onAuthStateChanged((user) => {
  if (user) {
    initApp();
  } else {
    window.location.href = "index.html";
  }
});
