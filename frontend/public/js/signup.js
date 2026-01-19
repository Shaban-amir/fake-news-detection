const apiUrl = "http://localhost:5000/api/auth"; // API Base URL

console.log("signup.js loaded");

// Function to validate email format (Gmail only)
const isValidEmail = (email) => {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;
  return emailRegex.test(email);
};

// Function to toggle password visibility - Improved
function togglePassword() {
  const passwordField = document.getElementById("signup-password");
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
  const signupButton = document.querySelector("button[type='submit']");
  const loader = document.getElementById("loader");

  if (signupButton && loader) {
    signupButton.textContent = "Sign Up";
    loader.style.display = "none";
  }
}

// Initialize everything when document loads
document.addEventListener("DOMContentLoaded", function () {
  // Set initial password field to password type and eye icon
  const passwordField = document.getElementById("signup-password");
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
  
  // Sign-up form submission
  const signupForm = document.getElementById("signup-form");
  if (signupForm) {
    signupForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      
      const name = document.getElementById("signup-name").value.trim();
      const email = document.getElementById("signup-email").value.trim();
      const password = document.getElementById("signup-password").value.trim();
      const messageBox = document.getElementById("message-box");
      const signupButton = document.querySelector("button[type='submit']");
      const loader = document.getElementById("loader");

      // Show loading animation
      if (loader) {
        signupButton.textContent = "";
        loader.style.display = "block";
      }

      // Clear previous messages
      if (messageBox) {
        messageBox.style.display = "none";
        messageBox.className = "";
        messageBox.innerHTML = "";
      }

      if (!name || !email || !password) {
        if (messageBox) {
          messageBox.style.display = "block";
          messageBox.className = "error";
          messageBox.innerHTML = "Please fill in all fields.";
        }
        resetButton();
        return;
      }

      if (!isValidEmail(email)) {
        if (messageBox) {
          messageBox.style.display = "block";
          messageBox.className = "error";
          messageBox.innerHTML = "Please enter a valid Gmail address (e.g., user@gmail.com).";
        }
        resetButton();
        return;
      }

      try {
        const response = await fetch(`${apiUrl}/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        });

        const data = await response.json();
        console.log("Parsed JSON:", data);

        if (response.ok) {
          if (messageBox) {
            messageBox.style.display = "block";
            messageBox.className = "success";
            messageBox.innerHTML = `
              <p>Account created successfully!</p>
              <p>An OTP has been sent to <strong>${email}</strong>. You will now be redirected to verify your email.</p>
            `;
          }
          
          // Reset the form
          signupForm.reset();
          
          // Redirect to OTP verification page
          setTimeout(() => {
            window.location.href = `/verify-otp.html?email=${encodeURIComponent(email)}`;
          }, 2000);
        } else {
          if (messageBox) {
            messageBox.style.display = "block";
            messageBox.className = "error";
            messageBox.innerHTML = data.message || "Failed to create account. Try again.";
          }
          resetButton();
        }

      } catch (err) {
        console.error("Error during sign-up:", err);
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