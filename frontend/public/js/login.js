const apiUrl = "http://localhost:5000/api/auth"; // API Base URL

// Function to toggle password visibility
function togglePassword() {
  const passwordField = document.getElementById("login-password");
  const toggleIcon = document.querySelector(".toggle-password");
  
  if (passwordField.type === "password") {
    passwordField.type = "text";
    toggleIcon.innerHTML = "🙈"; // Closed eye emoji when password is visible
  } else {
    passwordField.type = "password";
    toggleIcon.innerHTML = "👁️"; // Open eye emoji when password is hidden
  }
}

// Reset button text and loader
function resetButton() {
  const loginButton = document.querySelector("button[type='submit']");
  const loader = document.getElementById("loader");

  if (loginButton && loader) {
    loginButton.textContent = "Login";
    loader.style.display = "none";
  }
}

// Initialize everything when document loads
document.addEventListener("DOMContentLoaded", function () {
  console.log("Login script loaded");
  
  // Set initial password field to password type and eye icon
  const passwordField = document.getElementById("login-password");
  const toggleIcon = document.querySelector(".toggle-password");
  
  if (passwordField && toggleIcon) {
    passwordField.type = "password";
    toggleIcon.innerHTML = "👁️";
  }
  
  // Make sure the loader is initially hidden
  const loader = document.getElementById("loader");
  if (loader) {
    loader.style.display = "none";
  }
  
  // Check for verification success in URL params
  const urlParams = new URLSearchParams(window.location.search);
  const verified = urlParams.get('verified');
  const messageBox = document.getElementById("message-box");
  
  if (verified === 'true' && messageBox) {
    messageBox.style.display = "block";
    messageBox.className = "success";
    messageBox.innerHTML = "Email verified successfully! You can now login.";
    
    // Remove the parameter from URL
    window.history.replaceState({}, document.title, window.location.pathname);
  }
  
  // Login form submission
  const loginForm = document.getElementById("login-form");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      
      const email = document.getElementById("login-email").value.trim();
      const password = document.getElementById("login-password").value.trim();
      const messageBox = document.getElementById("message-box");
      const loginButton = document.querySelector("button[type='submit']");
      const loader = document.getElementById("loader");

      // Show loading animation
      if (loader) {
        loginButton.textContent = "";
        loader.style.display = "block";
      }

      // Clear previous messages
      if (messageBox) {
        messageBox.style.display = "none";
        messageBox.className = "";
        messageBox.innerHTML = "";
      }

      if (!email || !password) {
        if (messageBox) {
          messageBox.style.display = "block";
          messageBox.className = "error";
          messageBox.innerHTML = "Please fill in all fields.";
        }
        resetButton();
        return;
      }

      try {
        const response = await fetch(`${apiUrl}/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });

        const data = await response.json();
        console.log("Parsed JSON:", data);

        if (response.ok) {
          if (messageBox) {
            messageBox.style.display = "block";
            messageBox.className = "success";
            messageBox.innerHTML = "Login successful! Redirecting...";
          }
          
          // Save token to localStorage
          localStorage.setItem("token", data.token);
          
          // Redirect to dashboard
          window.location.href = "/dashboard.html";
        } else {
          // Check if OTP verification is required
          if (data.requiresOTP) {
            if (messageBox) {
              messageBox.style.display = "block";
              messageBox.className = "info";
              messageBox.innerHTML = data.message || "OTP verification required. Redirecting...";
            }
            
            // Redirect to OTP verification page
            setTimeout(() => {
              window.location.href = `/verify-otp.html?email=${encodeURIComponent(email)}`;
            }, 2000);
          } else {
            if (messageBox) {
              messageBox.style.display = "block";
              messageBox.className = "error";
              messageBox.innerHTML = data.message || "Login failed. Check your credentials.";
            }
            resetButton();
          }
        }

      } catch (err) {
        console.error("Error during login:", err);
        if (messageBox) {
          messageBox.style.display = "block";
          messageBox.className = "error";
          messageBox.innerHTML = "An error occurred. Please try again later.";
        }
        resetButton();
      }
    });
  }
});