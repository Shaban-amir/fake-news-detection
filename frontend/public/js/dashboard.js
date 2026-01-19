document.addEventListener("DOMContentLoaded", () => {
  // DOM Elements
  const menuToggle = document.getElementById("menuToggle");
  const fixedMenuToggle = document.getElementById("fixedMenuToggle");
  const sidebar = document.querySelector(".sidebar");
  const mainContent = document.querySelector(".main-content");
  const settingsBtn = document.getElementById("settingsBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const settingsModal = document.getElementById("settingsModal");
  const closeModal = document.querySelector(".close");
  const deleteAccountBtn = document.getElementById("deleteAccountBtn");
  const welcomeMessage = document.getElementById("animated-text");
  
  // Terms & About modals elements
  const termsModal = document.getElementById("termsModal");
  const aboutModal = document.getElementById("aboutModal");
  const termsBtn = document.getElementById("termsBtn");
  const aboutBtn = document.getElementById("aboutBtn");
  const termsClose = document.querySelector(".terms-close");
  const aboutClose = document.querySelector(".about-close");
  
  // Module navigation elements
  const moduleItems = document.querySelectorAll(".sidebar ul li");
  const moduleSections = document.querySelectorAll(".module-section");
  
  // Feedback system elements
  const accurateBtn = document.getElementById("accurateBtn");
  const inaccurateBtn = document.getElementById("inaccurateBtn");
  const feedbackDetail = document.getElementById("feedbackDetail");
  const submitFeedbackBtn = document.getElementById("submitFeedbackBtn");
  const feedbackSuccess = document.getElementById("feedbackSuccess");
  const starRatingContainer = document.getElementById("starRating");
  const starRatingElements = document.querySelectorAll(".star-rating .star");
  const noAnalysisMessage = document.getElementById("noAnalysisMessage");
  const feedbackOptions = document.getElementById("feedbackOptions");
  
  // News input elements
  const newsInput = document.getElementById("newsInput");
  const checkNewsBtn = document.getElementById("checkNewsBtn");
  const resultText = document.getElementById("resultText");
  const contentPreviewSection = document.getElementById("contentPreviewSection");
  const contentPreview = document.getElementById("contentPreview");
  const originalSourceLink = document.getElementById("originalSourceLink");

  // Track current analysis ID for feedback - Use sessionStorage for persistence
  let currentAnalysisId = sessionStorage.getItem('currentAnalysisId') || null;
  let currentRating = 0;
  
  // For pagination and check details
  let allChecks = []; // To store all checks
  let currentChecksPage = 1;
  let checksPerPage = 10;
  let selectedCheckId = null;

  // Get the token from URL or localStorage
  function getToken() {
      // First check URL for token parameter (for redirects from OAuth)
      const urlParams = new URLSearchParams(window.location.search);
      const tokenFromUrl = urlParams.get('token');
      
      if (tokenFromUrl) {
          // Save token to localStorage and clean URL
          localStorage.setItem('token', tokenFromUrl);
          
          // Remove token from URL to prevent leaking in browser history
          const newUrl = window.location.pathname;
          window.history.replaceState({}, document.title, newUrl);
      }
      
      // Return token from localStorage
      return localStorage.getItem('token');
  }

  // Check if user is logged in on page load
  const token = getToken();
  if (!token) {
      // If no token found, redirect to login page
      // For demo purposes, we'll allow anonymous usage with limited functionality
      console.log('No authentication token found. Some features will be limited.');
  } else {
      console.log('User is authenticated.');
      // Check if user is an admin
      checkAdminStatus();
  }

  // Check admin status and show admin features if applicable
  async function checkAdminStatus() {
      try {
          const token = getToken();
          if (!token) return;
          
          const response = await fetch("/api/auth/profile", {
              headers: { "Authorization": `Bearer ${token}` }
          });
          
          if (response.ok) {
              const userData = await response.json();
              if (userData.isAdmin) {
                  // Show admin-only elements
                  document.querySelectorAll('.admin-only').forEach(el => {
                      el.style.display = 'block';
                  });
              }
          }
      } catch (error) {
          console.error('Error checking admin status:', error);
      }
  }

  // Ensure modal is hidden on page load
  settingsModal.style.display = "none";
  if (termsModal) termsModal.style.display = "none";
  if (aboutModal) aboutModal.style.display = "none";
  
  // Show the first module by default (News Input)
  document.getElementById("newsInputSection").style.display = "block";
  document.getElementById("newsInputModule").classList.add("active");

  // Sidebar Toggle from inside sidebar
  menuToggle.addEventListener("click", function () {
      sidebar.classList.remove("active");
      mainContent.style.marginLeft = "0";
      mainContent.style.width = "100%";
  });
  
  // Sidebar Toggle from fixed button
  fixedMenuToggle.addEventListener("click", function () {
      sidebar.classList.add("active");
      mainContent.style.marginLeft = "260px";
      mainContent.style.width = "calc(100% - 260px)";
  });

  // Module Navigation
  moduleItems.forEach((item) => {
      item.addEventListener("click", function() {
          // Remove active class from all items
          moduleItems.forEach(i => i.classList.remove("active"));
          
          // Add active class to clicked item
          this.classList.add("active");
          
          // First hide ALL sections
          document.querySelectorAll(".module-section").forEach(section => {
              section.style.display = "none";
          });
          
          // Then show the selected section based on the clicked item's ID
          const moduleId = this.id;
          let sectionToShowId = "";
          
          switch(moduleId) {
              case "newsInputModule":
                  sectionToShowId = "newsInputSection";
                  break;
              case "verificationEngine":
                  sectionToShowId = "verificationSection";
                  loadStatistics(); // Load verification statistics
                  break;
              case "feedbackSystem":
                  sectionToShowId = "feedbackSection";
                  checkFeedbackState();
                  break;
              case "userDashboard":
                  sectionToShowId = "dashboardSection";
                  loadUserData(); // Load user data when dashboard is selected
                  break;
              case "activeLearning":
                  sectionToShowId = "activeLearningSection";
                  loadActiveLearningItem(); // Load an item to review when selected
                  break;
          }
          
          // Display the selected section
          if (sectionToShowId) {
              const sectionToShow = document.getElementById(sectionToShowId);
              if (sectionToShow) {
                  sectionToShow.style.display = "block";
                  console.log(`Showing section: ${sectionToShowId}`); // Debug message
              } else {
                  console.error(`Section with ID ${sectionToShowId} not found!`); // Error message
              }
          }
      });
  });

  // Check feedback state to show appropriate UI
  function checkFeedbackState() {
      currentAnalysisId = sessionStorage.getItem('currentAnalysisId');
      console.log('Checking feedback state, analysis ID:', currentAnalysisId);
      
      if (currentAnalysisId) {
          // Show feedback options if an analysis has been done
          if (noAnalysisMessage) noAnalysisMessage.style.display = "none";
          if (feedbackOptions) feedbackOptions.style.display = "block";
      } else {
          // Show message to analyze news first
          if (noAnalysisMessage) noAnalysisMessage.style.display = "block";
          if (feedbackOptions) feedbackOptions.style.display = "none";
      }
  }

  // Reset feedback form
  function resetFeedbackForm() {
      if (feedbackDetail) feedbackDetail.style.display = "none";
      if (feedbackSuccess) feedbackSuccess.style.display = "none";
      if (feedbackOptions) feedbackOptions.style.display = "none";
      
      const feedbackText = document.getElementById("feedbackText");
      if (feedbackText) feedbackText.value = "";
      
      resetStarRating();
  }

  // Settings Modal
  settingsBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      settingsModal.style.display = "flex";
  });

  closeModal.addEventListener("click", () => {
      settingsModal.style.display = "none";
  });

  // Close modal when clicking outside
  window.addEventListener("click", (event) => {
      if (event.target === settingsModal) {
          settingsModal.style.display = "none";
      }
      if (event.target === termsModal) {
          termsModal.style.display = "none";
      }
      if (event.target === aboutModal) {
          aboutModal.style.display = "none";
      }
  });

  // Terms & Conditions Modal
  if (termsBtn) {
      termsBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          termsModal.style.display = "flex";
          // Close the settings modal when opening terms
          settingsModal.style.display = "none";
      });
  }

  if (termsClose) {
      termsClose.addEventListener("click", () => {
          termsModal.style.display = "none";
      });
  }

  // About Us Modal
  if (aboutBtn) {
      aboutBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          aboutModal.style.display = "flex";
          // Close the settings modal when opening about
          settingsModal.style.display = "none";
      });
  }

  if (aboutClose) {
      aboutClose.addEventListener("click", () => {
          aboutModal.style.display = "none";
      });
  }

  // Dark Mode Toggle
  document.getElementById("darkModeToggle").addEventListener("click", () => {
      document.body.classList.toggle("dark-mode");
      localStorage.setItem("darkMode", document.body.classList.contains("dark-mode"));
  });

  // Load dark mode preference from localStorage
  if (localStorage.getItem("darkMode") === "true") {
      document.body.classList.add("dark-mode");
  }
  
  // Fix for news content visibility in light mode
  function updateModalVisibility() {
      // Find any open detail view modals
      const detailModals = document.querySelectorAll('.detail-view');
      detailModals.forEach(modal => {
          if (modal) {
              if (!document.body.classList.contains('dark-mode')) {
                  // Light mode specific adjustments
                  modal.style.backgroundColor = '#f8f9fa';
                  modal.style.color = '#212529';
                  
                  // Ensure content is visible
                  const contentElements = modal.querySelectorAll('.full-content');
                  contentElements.forEach(element => {
                      element.style.backgroundColor = 'rgba(245, 245, 245, 0.9)';
                      element.style.color = '#212529';
                      element.style.border = '1px solid #dee2e6';
                  });
              } else {
                  // Dark mode reset
                  modal.style.backgroundColor = '#222';
                  modal.style.color = '#fff';
                  
                  const contentElements = modal.querySelectorAll('.full-content');
                  contentElements.forEach(element => {
                      element.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
                      element.style.color = '#f8f9fa';
                      element.style.border = '1px solid #444';
                  });
              }
          }
      });
  }
  
  // Call this when dark mode changes
  document.getElementById("darkModeToggle").addEventListener("click", updateModalVisibility);
  
  // Language selection functionality is removed as per your new HTML

  // Delete Account
  deleteAccountBtn.addEventListener("click", async () => {
      if (confirm("Are you sure you want to delete your account permanently?")) {
          try {
              const token = getToken();
              if (!token) {
                  alert("Unauthorized. Please log in again.");
                  window.location.href = "/";
                  return;
              }

              const response = await fetch("/api/auth/delete-user", {
                  method: "DELETE",
                  headers: { "Authorization": `Bearer ${token}` }
              });

              if (response.ok) {
                  alert("Your account has been deleted.");
                  localStorage.removeItem("token");
                  window.location.href = "/";
              } else {
                  const data = await response.json();
                  alert("Error: " + data.message);
              }
          } catch (error) {
              console.error("Delete Account Error:", error);
              alert("Something went wrong. Try again.");
          }
      }
  });

  // Logout
  logoutBtn.addEventListener("click", () => {
      localStorage.removeItem("token");
      sessionStorage.removeItem('currentAnalysisId');
      window.location.href = "/";
  });

  // Animated Welcome Message
  const welcomeText = "Welcome to Fake News Detection System";
  let i = 0;

  function typeEffect() {
      if (i < welcomeText.length) {
          welcomeMessage.textContent += welcomeText.charAt(i);
          i++;
          setTimeout(typeEffect, 100);
      } else {
          welcomeMessage.classList.add("no-cursor"); // Removes cursor effect
          // Don't clear the text after animation completes
      }
  }

  setTimeout(() => {
      welcomeMessage.textContent = ""; // Clear initial text
      typeEffect();
  }, 500);

  // Star Rating System
  if (starRatingElements && starRatingElements.length > 0) {
      starRatingElements.forEach((star, index) => {
          // Mouse hover effect
          star.addEventListener("mouseover", () => {
              for (let i = 0; i <= index; i++) {
                  starRatingElements[i].classList.add("hover");
              }
          });
          
          star.addEventListener("mouseout", () => {
              starRatingElements.forEach(s => {
                  s.classList.remove("hover");
              });
              
              // Show current rating
              updateStarDisplay();
          });
          
          // Click to set rating
          star.addEventListener("click", () => {
              currentRating = index + 1;
              updateStarDisplay();
              console.log(`Star rating set to: ${currentRating}`);
          });
      });
  }
  
  // Update star display based on current rating
  function updateStarDisplay() {
      if (starRatingElements && starRatingElements.length > 0) {
          starRatingElements.forEach((star, index) => {
              if (index < currentRating) {
                  star.classList.add("selected");
              } else {
                  star.classList.remove("selected");
              }
          });
      }
  }
  
  // Reset star rating
  function resetStarRating() {
      currentRating = 0;
      updateStarDisplay();
  }

  // Function to update stats display after news analysis - Updated version
  function updateStatsAfterAnalysis(isFake) {
      // Only proceed if we have valid DOM elements
      const verifiedCountEl = document.getElementById("verifiedCount");
      const fakeNewsCountEl = document.getElementById("fakeNewsCount");
      const totalVerifiedEl = document.getElementById("totalVerified");
      
      if (verifiedCountEl && fakeNewsCountEl) {
          // Get current values and increment
          let verifiedCount = parseInt(verifiedCountEl.textContent) || 0;
          let fakeNewsCount = parseInt(fakeNewsCountEl.textContent) || 0;
          
          verifiedCount++;
          if (isFake) {
              fakeNewsCount++;
          }
          
          // Update the display
          verifiedCountEl.textContent = verifiedCount;
          fakeNewsCountEl.textContent = fakeNewsCount;
          
          // Update dashboard stats if elements exist
          if (totalVerifiedEl) {
              totalVerifiedEl.textContent = verifiedCount;
          }
      }
      
      // After analysis, reload statistics to ensure everything is up-to-date
      setTimeout(loadStatistics, 1000);
  }

  // Helper function to determine if input is a URL
  function isValidURL(string) {
      try {
          new URL(string);
          return true;
      } catch (_) {
          return false;
      }
  }

  // Helper function to extract domain from URL
  function extractDomain(url) {
      try {
          const urlObj = new URL(url);
          return urlObj.hostname;
      } catch (e) {
          return "unknown";
      }
  }
  
  // Helper function to create domain reliability indicator
  function getDomainReliabilityHTML(domain) {
      // List of generally trusted news domains
      const trustedDomains = [
          // Existing domains
          'bbc.com', 'bbc.co.uk', 'reuters.com', 'apnews.com', 'ap.org',
          'npr.org', 'nytimes.com', 'washingtonpost.com', 'wsj.com',
          'economist.com', 'theguardian.com', 'ft.com', 'bloomberg.com',
          'cnbc.com', 'time.com', 'cnn.com', 'pbs.org',
          
          // Pakistan news sources
          'dawn.com', 'thenews.com.pk', 'tribune.com.pk', 'nation.com.pk',
          'geo.tv', 'samaa.tv', 'arynews.tv', 'dailytimes.com.pk',
          'pakistantoday.com.pk', 'brecorder.com', 'express.pk', 'nawaiwaqt.com.pk',
          
          // India news sources
          'thehindu.com', 'hindustantimes.com', 'indianexpress.com', 'ndtv.com',
          'indiatoday.in', 'timesofindia.indiatimes.com', 'theprint.in', 'telegraphindia.com',
          'deccanherald.com', 'news18.com', 'thestatesman.com', 'livemint.com',
          'economictimes.indiatimes.com', 'thequint.com', 'republicworld.com',
          
          // Bangladesh news sources
          'thedailystar.net', 'prothomalo.com', 'bdnews24.com', 'dhakatribune.com',
          'newagebd.net', 'daily-sun.com', 'tbsnews.net', 'thefinancialexpress.com.bd',
          'observerbd.com', 'banglanews24.com', 'jugantor.com', 'ittefaq.com.bd',
          
          // Other international sources
          'aljazeera.com', 'france24.com', 'dw.com', 'straitstimes.com',
          'scmp.com', 'japantimes.co.jp', 'abc.net.au', 'themoscowtimes.com', 
          'globaltimes.cn', 'arabnews.com', 'haaretz.com', 'timesofisrael.com',
          'voanews.com', 'kyodonews.net', 'channelnewsasia.com', 'english.kyodonews.net',
          'asahi.com', 'koreatimes.co.kr', 'koreaherald.com', 'nation.africa',
          'mg.co.za', 'iol.co.za', 'news24.com', 'khaleejtimes.com', 'gulfnews.com'
      ];
      
      // Check if any trusted domain is part of the domain string
      const isTrusted = trustedDomains.some(trusted => domain.includes(trusted));
      
      if (isTrusted) {
          return `<div class="domain-indicator trusted">
              <i class="fas fa-check-circle"></i> 
              This is a generally trusted news source
          </div>`;
      }
      
      return `<div class="domain-indicator unknown">
          <i class="fas fa-question-circle"></i>
          Source reliability: Unknown
      </div>`;
  }

  // Check News Functionality - Updated version
  checkNewsBtn.addEventListener("click", async () => {
      const newsContent = newsInput.value.trim();
      
      if (!newsContent) {
          alert("Please enter a news article or URL");
          return;
      }
      
      resultText.textContent = "Analyzing...";
      
      // Reset content preview
      if (contentPreviewSection) contentPreviewSection.style.display = "none";
      if (contentPreview) contentPreview.innerHTML = "";
      if (originalSourceLink) originalSourceLink.style.display = "none";
      
      // Remove any existing related news containers
      const existingRelatedNews = document.querySelector('.related-news-container');
      if (existingRelatedNews) {
          existingRelatedNews.remove();
      }
      
      // Remove any existing "no related news" messages
      const existingNoRelatedNews = document.querySelector('.no-related-news');
      if (existingNoRelatedNews) {
          existingNoRelatedNews.remove();
      }
      
      try {
          const token = getToken();
          const headers = token ? 
              { 
                  "Content-Type": "application/json",
                  "Authorization": `Bearer ${token}` 
              } : 
              { "Content-Type": "application/json" };
          
          // Determine if input is a URL
          const isURL = isValidURL(newsContent);
          
          // Create request body based on input type
          const requestBody = isURL 
              ? { url: newsContent }
              : { newsContent: newsContent };
          
          // Use the ensemble API for better results
          const response = await fetch("/api/enhanced/analyze", {
              method: "POST",
              headers: headers,
              body: JSON.stringify(requestBody)
          });
          
          if (!response.ok) {
              throw new Error(`Failed to analyze news: ${response.status} ${response.statusText}`);
          }
          
          const data = await response.json();
          
          if (data.success) {
              const result = data.result;
              
              // Log the entire result object to debug
              console.log('API Response result:', result);
              
              // Check if all expected properties exist before accessing nested properties
              if (result && result.analysis) {
                  // Continue processing with result.analysis available
                  console.log('Analysis data available in response');
              } else {
                  console.log('Warning: result.analysis is missing in the response');
              }
              
              // Store current analysis ID for feedback
              currentAnalysisId = data.searchId;
              if (currentAnalysisId) {
                  console.log('Setting analysis ID in session storage:', currentAnalysisId);
                  sessionStorage.setItem('currentAnalysisId', currentAnalysisId);
              }
              
              // Show content preview if available and it's a URL
              if (isURL && contentPreviewSection && contentPreview) {
                  contentPreviewSection.style.display = "block";
                  
                  let previewHTML = '';
                  
                  // Add source information if available
                  if (result.sourceUrl) {
                      const domain = result.sourceUrl.hostname || extractDomain(newsContent);
                      previewHTML += `<div class="source-info">
                          <strong>Source:</strong> ${domain}
                          ${getDomainReliabilityHTML(domain)}
                      </div>`;
                      
                      // Add original link
                      if (originalSourceLink) {
                          originalSourceLink.href = result.sourceUrl.original || newsContent;
                          originalSourceLink.style.display = "inline-block";
                      }
                  }
                  
                  // Add actual content preview
                  if (data.analyzedText) {
                      // Format and display the first 600 characters
                      let textPreview = data.analyzedText.substring(0, 600);
                      textPreview += data.analyzedText.length > 600 ? "..." : "";
                      
                      previewHTML += `<div class="content-text">
                          <h4>Extracted Content:</h4>
                          <p>${textPreview}</p>
                      </div>`;
                  } else {
                      previewHTML += `<div class="content-text error">
                          <p>Could not extract content from the URL. Try pasting the article text directly.</p>
                      </div>`;
                  }
                  
                  // Check for verification results under any possible property path
                  let verificationResults = null;
                  if (result.analysis) {
                    // Try different possible paths where web verification might be stored
                    if (result.analysis.webVerification && result.analysis.webVerification.result) {
                      verificationResults = result.analysis.webVerification.result;
                    } else if (result.analysis.google && result.analysis.google.result) {
                      verificationResults = result.analysis.google.result;
                    } else if (result.analysis.google) {
                      verificationResults = result.analysis.google;
                    }
                  }
                  
                  // Add analysis details from Google verification if available
                  if (verificationResults) {
                      if (verificationResults.matchCount > 0 && verificationResults.topSources && verificationResults.topSources.length > 0) {
                          previewHTML += `<div class="verification-details">
                              <h4>Google News Verification:</h4>
                              <p>${verificationResults.message || 'Found matching sources'}</p>
                              <p>Found ${verificationResults.matchCount} matching source(s).</p>`;
                              
                          // Include top matching sources
                          if (verificationResults.topSources.length > 0) {
                              previewHTML += `<div class="matching-sources">
                                  <h5>Similar articles found:</h5>
                                  <ul>`;
                                      
                              verificationResults.topSources.slice(0, 3).forEach(source => {
                                  previewHTML += `<li>
                                      <a href="${source.link}" target="_blank">${source.title}</a>
                                      <small>${source.source}</small>
                                  </li>`;
                              });
                              
                              previewHTML += `</ul></div>`;
                          }
                          
                          previewHTML += `</div>`;
                      } else if (verificationResults.found === false) {
                          previewHTML += `<div class="verification-details warning">
                              <h4>No matching articles found in Google News</h4>
                              <p>This could indicate new, obscure, or potentially fabricated content.</p>
                          </div>`;
                      }
                  }
                  
                  contentPreview.innerHTML = previewHTML;
              }
              
              // Update UI based on result
              if (result.isFake) {
                  resultText.innerHTML = `<strong style="color: #dc3545">LIKELY FAKE NEWS</strong> (${result.confidence}% confidence)<br>${result.message}`;
                  updateStatsAfterAnalysis(true);
                  updateLocalStats(true);
              } else {
                  resultText.innerHTML = `<strong style="color: #28a745">LIKELY REAL NEWS</strong> (${result.confidence}% confidence)<br>${result.message}`;
                  updateStatsAfterAnalysis(false);
                  updateLocalStats(false);
              }
              
              // Display related news sources if available
              let relatedNewsHTML = '';
              
              // Check for verification results under any possible property path
              let verificationResults = null;
              if (result.analysis) {
                // Try different possible paths where web verification might be stored
                if (result.analysis.webVerification && result.analysis.webVerification.result) {
                  verificationResults = result.analysis.webVerification.result;
                } else if (result.analysis.google && result.analysis.google.result) {
                  verificationResults = result.analysis.google.result;
                } else if (result.analysis.google) {
                  verificationResults = result.analysis.google;
                }
              }
              
              // Display top sources if available through any path
              if (verificationResults && verificationResults.topSources && verificationResults.topSources.length > 0) {
                  relatedNewsHTML += `<div class="related-news-section">
                      <h4>Related News Articles:</h4>
                      <ul class="related-news-list">`;
                      
                  verificationResults.topSources.forEach(source => {
                      relatedNewsHTML += `
                          <li class="related-news-item">
                              <a href="${source.link}" target="_blank" class="related-news-link">${source.title}</a>
                              <span class="related-news-source">${source.source}</span>
                          </li>`;
                  });
                  
                  relatedNewsHTML += `</ul></div>`;
              }
              
              // Check for Guardian API results
              if (result.analysis && result.analysis.guardian && 
                  result.analysis.guardian.result && 
                  result.analysis.guardian.result.sources && 
                  result.analysis.guardian.result.sources.length > 0) {
                  
                  if (!relatedNewsHTML) {
                      relatedNewsHTML += `<div class="related-news-section">
                          <h4>Related News Articles:</h4>
                          <ul class="related-news-list">`;
                  } else if (!relatedNewsHTML.includes('<ul class="related-news-list">')) {
                      relatedNewsHTML += `<ul class="related-news-list">`;
                  }
                  
                  result.analysis.guardian.result.sources.forEach(source => {
                      relatedNewsHTML += `
                          <li class="related-news-item">
                              <a href="${source.url}" target="_blank" class="related-news-link">${source.title}</a>
                              <span class="related-news-source">${source.source}</span>
                          </li>`;
                  });
                  
                  if (!relatedNewsHTML.includes('</ul>')) {
                      relatedNewsHTML += `</ul></div>`;
                  }
              }
              
              // If we found related news, display it
              if (relatedNewsHTML) {
                  const relatedNewsContainer = document.createElement('div');
                  relatedNewsContainer.className = 'related-news-container';
                  relatedNewsContainer.innerHTML = relatedNewsHTML;
                  
                  // Add it after the result text
                  resultText.parentNode.insertBefore(relatedNewsContainer, resultText.nextSibling);
              } else {
                  // No related news found, display a message
                  const noRelatedNews = document.createElement('div');
                  noRelatedNews.className = 'no-related-news';
                  noRelatedNews.innerHTML = '<p>No related news articles found from trusted sources. This may indicate this is breaking news or potentially unreliable information.</p>';
                  
                  // Add it after the result text
                  resultText.parentNode.insertBefore(noRelatedNews, resultText.nextSibling);
              }
              
              // Reload statistics immediately to reflect the new check
              loadStatistics();
              
          }  else {
            resultText.textContent = data.message || "Error analyzing news.";
            console.error('Error from server:', data);
        }
    } catch (error) {
        console.error("News Check Error:", error);
        resultText.textContent = "Error analyzing news. Please try again later.";
    }
});

// Feedback System
if (accurateBtn) {
    accurateBtn.addEventListener("click", () => {
        currentAnalysisId = sessionStorage.getItem('currentAnalysisId');
        
        if (!currentAnalysisId) {
            alert("Please analyze news first before providing feedback.");
            // Redirect to the news input section
            document.getElementById("newsInputModule").click();
            return;
        }
        
        // Show the star rating
        starRatingContainer.style.display = "block";
        document.getElementById("submitAccurateFeedbackBtn").style.display = "block";
        if (feedbackDetail) feedbackDetail.style.display = "none";
        if (feedbackSuccess) feedbackSuccess.style.display = "none";
    });
}

// Submit accurate feedback with rating
const submitAccurateFeedbackBtn = document.getElementById("submitAccurateFeedbackBtn");
if (submitAccurateFeedbackBtn) {
    submitAccurateFeedbackBtn.addEventListener("click", async () => {
        if (currentRating === 0) {
            alert("Please select a star rating before submitting.");
            return;
        }
        
        try {
            const token = getToken();
            if (!token) {
                alert("Please log in to submit feedback.");
                return;
            }
            
            const response = await fetch("/api/ensemble/feedback", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({
                  searchId: currentAnalysisId,
                  isAccurate: true,
                  rating: currentRating
              })
          });
          
          if (response.ok) {
              starRatingContainer.style.display = "none";
              document.getElementById("submitAccurateFeedbackBtn").style.display = "none";
              feedbackSuccess.style.display = "block";
              // Update feedback count
              const feedbackCountEl = document.getElementById("totalFeedback");
             if (feedbackCountEl) {
                 let feedbackCount = parseInt(feedbackCountEl.textContent) || 0;
                 feedbackCountEl.textContent = feedbackCount + 1;
             }
             
             // Reset rating
             resetStarRating();
             
             // Update local feedback count for non-authenticated users
             if (!getToken()) {
                 const verified = parseInt(localStorage.getItem('verifiedCount') || '0');
                 const fake = parseInt(localStorage.getItem('fakeNewsCount') || '0');
                 const feedback = parseInt(localStorage.getItem('feedbackCount') || '0') + 1;
                 saveLocalStats(verified, fake, feedback);
             }
         } else {
             const data = await response.json();
             alert("Error: " + (data.message || "Failed to submit feedback"));
         }
     } catch (error) {
         console.error("Feedback Error:", error);
         alert("Error submitting feedback. Please try again.");
     }
 });
}

if (inaccurateBtn) {
 inaccurateBtn.addEventListener("click", () => {
     currentAnalysisId = sessionStorage.getItem('currentAnalysisId');
     
     if (!currentAnalysisId) {
         alert("Please analyze news first before providing feedback.");
         // Redirect to the news input section
         document.getElementById("newsInputModule").click();
         return;
     }
     
     if (feedbackDetail) feedbackDetail.style.display = "block";
     if (starRatingContainer) starRatingContainer.style.display = "block";
     
     if (document.getElementById("submitAccurateFeedbackBtn")) {
         document.getElementById("submitAccurateFeedbackBtn").style.display = "none";
     }
     
     if (feedbackSuccess) feedbackSuccess.style.display = "none";
 });
}

if (submitFeedbackBtn) {
 submitFeedbackBtn.addEventListener("click", async () => {
     currentAnalysisId = sessionStorage.getItem('currentAnalysisId');
     const feedbackText = document.getElementById("feedbackText");
     
     if (!currentAnalysisId) {
         alert("Please analyze news first before providing feedback.");
         document.getElementById("newsInputModule").click();
         return;
     }
     
     if (!feedbackText || !feedbackText.value.trim()) {
         alert("Please provide details about the inaccuracy");
         return;
     }
     
     if (currentRating === 0) {
         alert("Please select a star rating before submitting.");
         return;
     }
     
     try {
         const token = getToken();
         if (!token) {
             alert("Please log in to submit feedback.");
             return;
         }
         
         const response = await fetch("/api/ensemble/feedback", {
             method: "POST",
             headers: {
                 "Content-Type": "application/json",
                 "Authorization": `Bearer ${token}`
             },
             body: JSON.stringify({
                 searchId: currentAnalysisId,
                 isAccurate: false,
                 feedbackDetail: feedbackText.value.trim(),
                 rating: currentRating
             })
         });
         
         if (response.ok) {
             if (feedbackText) feedbackText.value = "";
             if (feedbackDetail) feedbackDetail.style.display = "none";
             if (starRatingContainer) starRatingContainer.style.display = "none";
             if (feedbackSuccess) feedbackSuccess.style.display = "block";
             
             // Update feedback count
             const feedbackCountEl = document.getElementById("totalFeedback");
             if (feedbackCountEl) {
                 let feedbackCount = parseInt(feedbackCountEl.textContent) || 0;
                 feedbackCountEl.textContent = feedbackCount + 1;
             }
             
             // Reset rating
             resetStarRating();
         } else {
             const data = await response.json();
             alert("Error: " + (data.message || "Failed to submit feedback"));
         }
     } catch (error) {
         console.error("Feedback Error:", error);
         alert("Error submitting feedback. Please try again.");
     }
 });
}

// Function to update pagination controls
function updatePaginationControls(currentPage, totalPages) {
 const prevBtn = document.getElementById("prevChecksPage");
 const nextBtn = document.getElementById("nextChecksPage");
 const pageInfo = document.getElementById("checksPageInfo");
 
 if (prevBtn && nextBtn && pageInfo) {
     prevBtn.disabled = currentPage <= 1;
     nextBtn.disabled = currentPage >= totalPages;
     pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
     currentChecksPage = currentPage;
 }
}

// Update the recent checks list in the UI with clickable items
function updateRecentChecks(checks) {
 const recentList = document.getElementById("recentChecksList");
 if (!recentList) return;
 
 // Clear current list
 recentList.innerHTML = '';
 
 if (!checks || checks.length === 0) {
     // Add empty message if no checks
     const li = document.createElement("li");
     li.className = "no-records";
     li.textContent = "No recent verification history";
     recentList.appendChild(li);
     return;
 }
 
 // Add each check to the list
 checks.forEach(check => {
     const li = document.createElement("li");
     
     // Format the date
     const date = new Date(check.timestamp);
     const formattedDate = date.toLocaleString('en-US', {
         month: 'short',
         day: 'numeric',
         year: 'numeric',
         hour: '2-digit',
         minute: '2-digit'
     });
     
     // Create a truncated version of the search query
     const truncatedQuery = check.searchQuery.length > 50 
         ? check.searchQuery.substring(0, 50) + '...' 
         : check.searchQuery;
         
     li.innerHTML = `
         <div class="check-query">${truncatedQuery}</div>
         <div class="check-result">
             <span class="${check.result === 'Fake' ? 'fake' : 'real'}">
                 ${check.result} (${check.confidence}%)
             </span>
             <small>${formattedDate}</small>
         </div>
     `;
     
     // Store check ID as data attribute
     li.dataset.checkId = check._id;
     
     // Add click event to show details
     li.addEventListener("click", () => {
         showCheckDetails(check._id);
     });
     
     recentList.appendChild(li);
 });
}

// Function to show check details
async function showCheckDetails(checkId) {
 try {
     selectedCheckId = checkId;
     
     // Find check in current list first
     let checkData = allChecks.find(check => check._id === checkId);
     
     // If not found in current list, fetch from API
     if (!checkData) {
         const token = getToken();
         if (!token) {
             alert("You must be logged in to view details");
             return;
         }
         
         const response = await fetch(`/api/ensemble/check/${checkId}`, {
             headers: {
                 "Authorization": `Bearer ${token}`,
                 "Content-Type": "application/json"
             }
         });
         
         if (!response.ok) {
             throw new Error(`Failed to fetch check details: ${response.status}`);
         }
         
         const data = await response.json();
         if (!data.success || !data.check) {
             throw new Error("Failed to get check details");
         }
         
         checkData = data.check;
     }
     
     // Now we have the check data, display it
     const detailView = document.getElementById("checkDetailView");
     const detailTitle = document.getElementById("detailTitle");
     const detailResultBadge = document.getElementById("detailResultBadge");
     const detailTimestamp = document.getElementById("detailTimestamp");
     const detailContent = document.getElementById("detailContent");
     const detailAnalysis = document.getElementById("detailAnalysis");
     const detailRelatedNews = document.getElementById("detailRelatedNews");
     
     // Set title (use the first sentence or truncated query)
     const firstSentence = checkData.searchQuery.split('.')[0];
     detailTitle.textContent = firstSentence.length > 100 
         ? firstSentence.substring(0, 100) + '...'
         : firstSentence;
     
     // Set result badge
     detailResultBadge.textContent = checkData.result;
     detailResultBadge.className = `detail-result-badge ${checkData.result === 'Fake' ? 'fake' : 'real'}`;
     
     // Set timestamp
     const date = new Date(checkData.timestamp);
     detailTimestamp.textContent = date.toLocaleString('en-US', {
         weekday: 'long',
         year: 'numeric',
         month: 'long',
         day: 'numeric',
         hour: '2-digit',
         minute: '2-digit'
     });
     
     // Set content
     detailContent.textContent = checkData.searchQuery;
     
     // Set analysis details
     if (checkData.analysis) {
         let analysisHTML = `
             <div class="analysis-summary">
                 <p><strong>Confidence:</strong> ${checkData.confidence}%</p>
             </div>
         `;
         
         // Add model predictions if available
         if (checkData.analysis.ensemble && checkData.analysis.ensemble.modelResults) {
             analysisHTML += `<div class="model-predictions">
                 <h6>Model Predictions:</h6>
                 <ul>`;
             
             for (const [model, prediction] of Object.entries(checkData.analysis.ensemble.modelResults)) {
                 analysisHTML += `<li>${model}: ${prediction ? 'Fake' : 'Real'}</li>`;
             }
             
             analysisHTML += `</ul></div>`;
         }
         
         // Add Google verification if available
         if (checkData.analysis.google) {
             const google = checkData.analysis.google;
             analysisHTML += `<div class="google-verification">
                 <h6>Google News Verification:</h6>
                 <p>${google.message || 'No additional information available'}</p>
             </div>`;
         }
         
         detailAnalysis.innerHTML = analysisHTML;
     } else {
         detailAnalysis.innerHTML = '<p>No detailed analysis available</p>';
     }
     
     // Check for verification results under any possible property path
     let verificationResults = null;
     if (checkData.analysis) {
       // Try different possible paths where web verification might be stored
       if (checkData.analysis.webVerification && checkData.analysis.webVerification.result) {
         verificationResults = checkData.analysis.webVerification.result;
       } else if (checkData.analysis.google && checkData.analysis.google.result) {
         verificationResults = checkData.analysis.google.result;
       } else if (checkData.analysis.google) {
         verificationResults = checkData.analysis.google;
       }
     }
     
     // Set related news sources
     if (verificationResults && verificationResults.topSources && verificationResults.topSources.length > 0) {
         const sources = verificationResults.topSources;
         
         detailRelatedNews.innerHTML = '';
         
         sources.forEach(source => {
             const li = document.createElement('li');
             li.innerHTML = `
                 <a href="${source.link}" target="_blank">${source.title}</a>
                 <span class="source-info">${source.source || 'Unknown source'}</span>
             `;
             detailRelatedNews.appendChild(li);
         });
     } else {
         detailRelatedNews.innerHTML = '<li class="no-records">No related sources found</li>';
     }
     
     // Show the detail view
     detailView.style.display = "block";
     
     // Scroll to the detail view
     detailView.scrollIntoView({ behavior: 'smooth' });
     
     // Update modal visibility for light/dark mode
     updateModalVisibility();
     
 } catch (error) {
     console.error("Error showing check details:", error);
     alert("Failed to load check details. Please try again.");
 }
}

// Active Learning functionality - UPDATED VERSION
async function loadActiveLearningItem() {
try {
 // Only show if user is logged in
 if (!getToken()) {
   const container = document.getElementById('active-learning-item');
   container.innerHTML = '<p class="login-required">Please log in to help improve our system.</p>';
   return;
 }
 
 const container = document.getElementById('active-learning-item');
 container.innerHTML = '<p class="loading">Loading your content for review...</p>';
 
 // First try to load the user's own history
 const userHistoryResponse = await fetch('/api/feedback/user-history', {
   headers: {
     'Authorization': `Bearer ${getToken()}`
   }
 });
 
 if (!userHistoryResponse.ok) {
   throw new Error(`Failed to load user history: ${userHistoryResponse.statusText}`);
 }
 
 const historyData = await userHistoryResponse.json();
 
 if (!historyData.success || !historyData.feedbackHistory || historyData.feedbackHistory.length === 0) {
   // If no user history, get suggestion item
   const suggestionResponse = await fetch('/api/feedback/get-suggestion', {
     headers: {
       'Authorization': `Bearer ${getToken()}`
     }
   });
   
   if (!suggestionResponse.ok) {
     throw new Error(`Failed to load suggestion item: ${suggestionResponse.statusText}`);
   }
   
   const suggestionData = await suggestionResponse.json();
   
   if (!suggestionData.success || !suggestionData.item) {
     container.innerHTML = `
       <div class="no-items-container">
         <p class="no-items">No items available for review at this time.</p>
         <p>Try analyzing some news articles first, or check back later!</p>
         <button id="try-analyze-btn" class="primary-btn">Analyze News</button>
       </div>
     `;
     
     // Add navigation to news analysis section
     const tryAnalyzeBtn = document.getElementById('try-analyze-btn');
     if (tryAnalyzeBtn) {
       tryAnalyzeBtn.addEventListener('click', function() {
         document.getElementById("newsInputModule").click();
       });
     }
     return;
   }
   
   // Display the suggestion item
   displayActiveLearningItem(container, suggestionData.item, false);
   return;
 }
 
 // Display user's history
 displayUserHistory(container, historyData.feedbackHistory);
 
} catch (error) {
 console.error('Error loading active learning items:', error);
 const container = document.getElementById('active-learning-item');
 container.innerHTML = `
   <div class="error-container">
     <p class="error">Unable to load content for review</p>
     <p class="error-details">${error.message}</p>
     <button class="analyze-btn">Analyze News</button>
     <button class="retry-btn">Try Again</button>
   </div>
 `;
 
 // Add retry button functionality
 const retryBtn = container.querySelector('.retry-btn');
 if (retryBtn) {
   retryBtn.addEventListener('click', loadActiveLearningItem);
 }
 
 // Add analyze button functionality
 const analyzeBtn = container.querySelector('.analyze-btn');
 if (analyzeBtn) {
   analyzeBtn.addEventListener('click', function() {
     document.getElementById("newsInputModule").click();
   });
 }
}
}

// Helper function to display user history with updated modal functionality
function displayUserHistory(container, history) {
let html = `
 <div class="user-history-container">
   <h3>Your News History</h3>
   <p>Review your previous submissions and update your feedback:</p>
   <div class="history-items">
`;

history.forEach(item => {
 const truncatedContent = item.newsContent.length > 150 ? 
   item.newsContent.substring(0, 150) + '...' : 
   item.newsContent;
 
 html += `
   <div class="history-item">
     <div class="item-content">
       <p>${truncatedContent}</p>
     </div>
     <div class="item-verdicts">
       <span class="model-verdict ${item.modelVerdict.toLowerCase()}-verdict">
         Model: ${item.modelVerdict}
       </span>
       <span class="user-verdict ${item.userVerdict.toLowerCase()}-verdict">
         Your verdict: ${item.userVerdict}
       </span>
     </div>
     <div class="item-actions">
       <button class="view-btn" data-id="${item._id}">View Details</button>
       <button class="update-btn" data-id="${item._id}">Update Feedback</button>
     </div>
   </div>
 `;
});

html += `
   </div>
   <div class="suggestion-section">
     <h4>Want to review more content?</h4>
     <button id="get-new-suggestion" class="primary-btn">Get New Item to Review</button>
   </div>
 </div>
`;

container.innerHTML = html;

// Add event listeners for view buttons
container.querySelectorAll('.view-btn, .update-btn').forEach(btn => {
 btn.addEventListener('click', async function() {
   const itemId = this.dataset.id;
   const isUpdate = this.classList.contains('update-btn');
   
   try {
     const response = await fetch(`/api/feedback/get-item/${itemId}`, {
       headers: {
         'Authorization': `Bearer ${getToken()}`
       }
     });
     
     if (!response.ok) {
       throw new Error('Failed to load item details');
     }
     
     const data = await response.json();
     if (!data.success || !data.item) {
       throw new Error('Item not found');
     }
     
     // Create overlay and modal for the detail view
     const overlay = document.createElement('div');
     overlay.className = 'overlay-background';
     
     const detailModal = document.createElement('div');
     detailModal.className = 'detail-view';
     detailModal.dataset.itemId = itemId;
     
     // Create modal content with header, close button, and content
     detailModal.innerHTML = `
       <div class="detail-header">
         <h3>News Content</h3>
         <button class="close-btn">&times;</button>
       </div>
       <div class="detail-content">
         <p class="full-content">${data.item.newsContent}</p>
         <div class="verdict-info">
           <p><strong>Current model verdict:</strong> ${data.item.modelVerdict}</p>
           <p><strong>Your current verdict:</strong> ${data.item.userVerdict}</p>
         </div>
         ${isUpdate ? `
           <div class="update-verdict">
             <p><strong>Update your verdict:</strong></p>
             <div class="detail-actions">
               <button id="mark-real" class="verdict-btn real">Mark as Real</button>
               <button id="mark-fake" class="verdict-btn fake">Mark as Fake</button>
               <button id="mark-unsure" class="verdict-btn skip">Not Sure / Skip</button>
             </div>
           </div>
         ` : ''}
       </div>
     `;
     
     // Append to body
     document.body.appendChild(overlay);
     document.body.appendChild(detailModal);
     
     // Add close functionality
     const closeBtn = detailModal.querySelector('.close-btn');
     closeBtn.addEventListener('click', function() {
       overlay.remove();
       detailModal.remove();
     });
     
     // Close on overlay click too
     overlay.addEventListener('click', function() {
       overlay.remove();
       detailModal.remove();
     });
     
     // Apply appropriate styles based on light/dark mode
     updateModalVisibility();
     
     // Add verdict button functionality
     if (isUpdate) {
       const markRealBtn = detailModal.querySelector('#mark-real');
       const markFakeBtn = detailModal.querySelector('#mark-fake');
       const markUnsureBtn = detailModal.querySelector('#mark-unsure');
       
       [markRealBtn, markFakeBtn, markUnsureBtn].forEach(btn => {
         btn.addEventListener('click', async function() {
           let verdict = 'Unsure';
           
           if (this.id === 'mark-real') verdict = 'Real';
           else if (this.id === 'mark-fake') verdict = 'Fake';
           
           try {
             const response = await fetch('/api/feedback/submit-learning', {
               method: 'POST',
               headers: {
                 'Content-Type': 'application/json',
                 'Authorization': `Bearer ${getToken()}`
               },
               body: JSON.stringify({
                 itemId,
                 userVerdict: verdict
               })
             });
             
             if (!response.ok) {
               throw new Error('Failed to update verdict');
             }
             
             // Show success message in modal
             detailModal.innerHTML = `
               <div class="detail-header">
                 <h3>Feedback Updated</h3>
                 <button class="close-btn">&times;</button>
               </div>
               <div class="thank-you">
                 <p>Thank you for your feedback!</p>
                 <p>Your verdict has been updated to: <strong>${verdict}</strong></p>
               </div>
             `;
             
             // Apply appropriate styles based on light/dark mode
             updateModalVisibility();
             
             // Add close button functionality
             detailModal.querySelector('.close-btn').addEventListener('click', function() {
               overlay.remove();
               detailModal.remove();
               loadActiveLearningItem(); // Reload to show updated data
             });
             
             // Auto close after delay
             setTimeout(() => {
               if (document.contains(overlay)) {
                 overlay.remove();
                 detailModal.remove();
                 loadActiveLearningItem(); // Reload to show updated data
               }
             }, 3000);
             
           } catch (error) {
             console.error('Error updating verdict:', error);
             detailModal.innerHTML = `
               <div class="detail-header">
                 <h3>Error</h3>
                 <button class="close-btn">&times;</button>
               </div>
               <div class="error">
                 <p>Failed to update your feedback: ${error.message}</p>
                 <button class="primary-btn try-again-btn">Try Again</button>
               </div>
             `;
             
             // Apply appropriate styles based on light/dark mode
             updateModalVisibility();
             
             // Add close and try again functionality
             detailModal.querySelector('.close-btn').addEventListener('click', function() {
               overlay.remove();
               detailModal.remove();
             });
             
             detailModal.querySelector('.try-again-btn').addEventListener('click', function() {
               overlay.remove();
               detailModal.remove();
               // Reopen the modal
               btn.click();
             });
           }
         });
       });
     }
     
   } catch (error) {
     console.error('Error loading item details:', error);
     alert('Error loading details: ' + error.message);
   }
 });
});
// Add "Get New Item to Review" functionality
const newSuggestionBtn = document.getElementById('get-new-suggestion');
if (newSuggestionBtn) {
  newSuggestionBtn.addEventListener('click', async function() {
    try {
      const response = await fetch('/api/feedback/get-suggestion', {
        headers: {
          'Authorization': `Bearer ${getToken()}`
        }
      });
      
      if (!response.ok) {
        throw new Error(`Failed to load suggestion: ${response.statusText}`);
      }
      
      const data = await response.json();
      
      if (!data.success || !data.item) {
        alert('No new items available for review at this time.');
        return;
      }
      
      // Create overlay and modal for the new item
      const overlay = document.createElement('div');
      overlay.className = 'overlay-background';
      
      const detailModal = document.createElement('div');
      detailModal.className = 'detail-view';
      detailModal.dataset.itemId = data.item._id;
      
      // Create modal content with the new item
      detailModal.innerHTML = `
        <div class="detail-header">
          <h3>New Content to Review</h3>
          <button class="close-btn">&times;</button>
        </div>
        <div class="detail-content">
          <p class="full-content">${data.item.newsContent}</p>
          <div class="verdict-info">
            <p><strong>Model verdict:</strong> ${data.item.modelVerdict}</p>
          </div>
          <div class="update-verdict">
            <p><strong>What's your verdict?</strong></p>
            <div class="detail-actions">
              <button id="mark-real" class="verdict-btn real">Mark as Real</button>
              <button id="mark-fake" class="verdict-btn fake">Mark as Fake</button>
              <button id="mark-unsure" class="verdict-btn skip">Not Sure / Skip</button>
            </div>
          </div>
        </div>
      `;
      
      // Append to body
      document.body.appendChild(overlay);
      document.body.appendChild(detailModal);
      
      // Apply appropriate styles based on light/dark mode
      updateModalVisibility();
      
      // Add close functionality
      const closeBtn = detailModal.querySelector('.close-btn');
      closeBtn.addEventListener('click', function() {
        overlay.remove();
        detailModal.remove();
      });
      
      // Close on overlay click too
      overlay.addEventListener('click', function() {
        overlay.remove();
        detailModal.remove();
      });
      
      // Add verdict button functionality
      const markRealBtn = detailModal.querySelector('#mark-real');
      const markFakeBtn = detailModal.querySelector('#mark-fake');
      const markUnsureBtn = detailModal.querySelector('#mark-unsure');
      
      [markRealBtn, markFakeBtn, markUnsureBtn].forEach(btn => {
        btn.addEventListener('click', async function() {
          let verdict = 'Unsure';
          
          if (this.id === 'mark-real') verdict = 'Real';
          else if (this.id === 'mark-fake') verdict = 'Fake';
          
          try {
            const response = await fetch('/api/feedback/submit-learning', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${getToken()}`
              },
              body: JSON.stringify({
                itemId: data.item._id,
                userVerdict: verdict
              })
            });
            
            if (!response.ok) {
              throw new Error('Failed to submit verdict');
            }
            
            // Show success message in modal
            detailModal.innerHTML = `
              <div class="detail-header">
                <h3>Feedback Submitted</h3>
                <button class="close-btn">&times;</button>
              </div>
              <div class="thank-you">
                <p>Thank you for your feedback!</p>
                <p>Your verdict: <strong>${verdict}</strong></p>
                <button id="review-another" class="primary-btn">Review Another</button>
              </div>
            `;
            
            // Apply appropriate styles based on light/dark mode
            updateModalVisibility();
            
            // Add close button functionality
            detailModal.querySelector('.close-btn').addEventListener('click', function() {
              overlay.remove();
              detailModal.remove();
              loadActiveLearningItem(); // Reload to show updated data
            });
            
            // Add "Review Another" button
            detailModal.querySelector('#review-another').addEventListener('click', function() {
              overlay.remove();
              detailModal.remove();
              newSuggestionBtn.click(); // Click the get new suggestion button
            });
            
          } catch (error) {
            console.error('Error submitting verdict:', error);
            detailModal.innerHTML = `
              <div class="detail-header">
                <h3>Error</h3>
                <button class="close-btn">&times;</button>
              </div>
              <div class="error">
                <p>Failed to submit your feedback: ${error.message}</p>
                <button class="primary-btn try-again-btn">Try Again</button>
              </div>
            `;
            
            // Apply appropriate styles based on light/dark mode
            updateModalVisibility();
            
            // Add close and try again functionality
            detailModal.querySelector('.close-btn').addEventListener('click', function() {
              overlay.remove();
              detailModal.remove();
            });
            
            detailModal.querySelector('.try-again-btn').addEventListener('click', function() {
              overlay.remove();
              detailModal.remove();
              // Reopen the modal
              newSuggestionBtn.click();
            });
          }
        });
      });
      
    } catch (error) {
      console.error('Error getting new suggestion:', error);
      alert('Error: ' + error.message);
    }
  });
}
}

// Helper function to display a single active learning item
function displayActiveLearningItem(container, item, showBackButton = false) {
let html = `
  <div class="learning-content">
    ${showBackButton ? '<button id="back-to-history" class="secondary-btn">← Back to History</button>' : ''}
    <p class="item-intro">We'd like your opinion on this news:</p>
    <p class="item-text">${item.newsContent.substring(0, 200)}...</p>
    <button class="view-full-btn">View Full Text</button>
    
    <div class="full-text-container" style="display: none;">
      <p>${item.newsContent}</p>
    </div>
  </div>
  
  <div class="learning-actions">
    <p>Do you think this is real or fake news?</p>
    <div class="action-buttons">
      <button class="verdict-btn real" data-id="${item._id}" data-verdict="Real">Real News</button>
      <button class="verdict-btn fake" data-id="${item._id}" data-verdict="Fake">Fake News</button>
      <button class="verdict-btn skip" data-id="${item._id}" data-verdict="Unsure">Not Sure / Skip</button>
    </div>
  </div>
`;

container.innerHTML = html;
   
   // Add event listeners
   container.querySelector('.view-full-btn').addEventListener('click', function() {
     const fullText = container.querySelector('.full-text-container');
     if (fullText.style.display === 'none') {
       fullText.style.display = 'block';
       this.textContent = 'Show Less';
     } else {
       fullText.style.display = 'none';
       this.textContent = 'View Full Text';
     }
   });
   
   // Add back button functionality
   if (showBackButton) {
     const backBtn = container.querySelector('#back-to-history');
     if (backBtn) {
       backBtn.addEventListener('click', loadActiveLearningItem);
     }
   }
   
   // Add click events for verdict buttons
   container.querySelectorAll('.verdict-btn').forEach(btn => {
      btn.addEventListener('click', async function() {
          const itemId = this.dataset.id;
          const verdict = this.dataset.verdict;
          
          // Skip just loads user history again
          if (verdict === 'Unsure') {
            loadActiveLearningItem();
            return;
          }
          
          try {
            const response = await fetch('/api/feedback/submit-learning', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${getToken()}`
              },
              body: JSON.stringify({
                itemId,
                userVerdict: verdict
              })
            });
            
            if (!response.ok) {
              throw new Error('Failed to submit verdict');
            }
            
            // Show thank you message then load history again
            container.innerHTML = '<p class="thank-you">Thank you for your input! It helps us improve our detection.</p>';
            
            setTimeout(() => {
              loadActiveLearningItem();
            }, 2000);
            
          } catch (error) {
            console.error('Error submitting verdict:', error);
            container.innerHTML = `
              <div class="error-container">
                <p class="error">Error submitting your feedback: ${error.message}</p>
                <button class="retry-btn">Try Again</button>
              </div>
            `;
            
            const retryBtn = container.querySelector('.retry-btn');
            if (retryBtn) {
              retryBtn.addEventListener('click', loadActiveLearningItem);
            }
          }
        });
      });
    }

  // Helper Functions
  async function loadUserData() {
      try {
          const token = getToken();
          if (!token) {
              // Display anonymous user info
              document.getElementById("userName").innerHTML = `User Name: <span>Guest</span>`;
              document.getElementById("userEmail").innerHTML = `Email: <span>Not logged in</span>`;
              document.getElementById("dateJoined").innerHTML = `Member Since: <span>N/A</span>`;
              document.getElementById("totalVerified").textContent = "0";
              document.getElementById("totalFeedback").textContent = "0";
              return;
          }
          
          // Get user profile
          const userResponse = await fetch("/api/auth/profile", {
              headers: { "Authorization": `Bearer ${token}` }
          });
          
          if (!userResponse.ok) {
              throw new Error(`Failed to load user data: ${userResponse.status}`);
          }
          
          const userData = await userResponse.json();
          
          // Display user info
          document.getElementById("userName").innerHTML = `User Name: <span>${userData.name || 'Unknown'}</span>`;
          document.getElementById("userEmail").innerHTML = `Email: <span>${userData.email || 'Unknown'}</span>`;
          
          // Format date joined - Handle different date formats
          try {
              let formattedDate = "Unknown";
              
              if (userData.createdAt) {
                  // Use createdAt if available
                  const joinDate = new Date(userData.createdAt);
                  formattedDate = joinDate.toLocaleDateString('en-US', { 
                      year: 'numeric', 
                      month: 'long', 
                      day: 'numeric' 
                  });
              } else if (userData._id) {
                  // Extract timestamp from MongoDB ObjectID (first 4 bytes represent seconds since Unix epoch)
                  const objectId = userData._id;
                  
                  if (objectId && objectId.length >= 24) {
                      // Extract the timestamp from the ObjectID (first 4 bytes = timestamp)
                      const timestamp = parseInt(objectId.substring(0, 8), 16) * 1000;
                      const joinDate = new Date(timestamp);
                      
                      if (!isNaN(joinDate.getTime())) {
                          formattedDate = joinDate.toLocaleDateString('en-US', { 
                              year: 'numeric', 
                              month: 'long', 
                              day: 'numeric' 
                          });
                      }
                  }
              }
              // Check for valid date object format
              else if (userData.joinDate) {
                  // Try to use joinDate if available
                  const joinDate = new Date(userData.joinDate);
                  if (!isNaN(joinDate.getTime())) {
                      formattedDate = joinDate.toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric'
                      });
                  }
              }
              
              document.getElementById("dateJoined").innerHTML = `Member Since: <span>${formattedDate}</span>`;
          } catch (dateError) {
              console.error("Error formatting date:", dateError);
              document.getElementById("dateJoined").innerHTML = `Member Since: <span>Unknown</span>`;
          }
          
          // Load statistics
          loadStatistics();
          
      } catch (error) {
          console.error("Error loading user data:", error);
          document.getElementById("userName").innerHTML = `User Name: <span>Error loading data</span>`;
          document.getElementById("userEmail").innerHTML = `Email: <span>Please try again</span>`;
          document.getElementById("dateJoined").innerHTML = `Member Since: <span>Unknown</span>`;
      }
  }

  // Updated loadStatistics function
  async function loadStatistics() {
      try {
          const token = getToken();
          
          // Default stats for not logged in or error
          let stats = {
              totalVerified: 0,
              fakeNewsCount: 0,
              feedbackCount: 0,
              recentChecks: []
          };
          
          if (token) {
              try {
                  const response = await fetch("/api/ensemble/statistics?page=" + currentChecksPage + "&limit=" + checksPerPage, {
                      headers: { 
                          "Authorization": `Bearer ${token}`,
                          "Content-Type": "application/json"
                      }
                  });
                  
                  if (response.ok) {
                      const data = await response.json();
                      if (data.success && data.statistics) {
                          stats = data.statistics;
                          allChecks = stats.recentChecks || [];
                          console.log('Loaded statistics:', stats); // Debug log
                      }
                  } else {
                      console.error("Failed to load statistics:", response.status);
                  }
              } catch (error) {
                  console.error("Error fetching statistics:", error);
              }
          } else {
              // For demo purposes, get stats from localStorage if not logged in
              const localVerified = parseInt(localStorage.getItem('verifiedCount') || '0');
              const localFake = parseInt(localStorage.getItem('fakeNewsCount') || '0');
              const localFeedback = parseInt(localStorage.getItem('feedbackCount') || '0');
              
              stats = {
                  totalVerified: localVerified,
                  fakeNewsCount: localFake,
                  feedbackCount: localFeedback,
                  recentChecks: [],
                  totalPages: 1
              };
          }
          
          // Update verification stats in UI
          const verifiedCountEl = document.getElementById("verifiedCount");
          const fakeNewsCountEl = document.getElementById("fakeNewsCount");
          
          if (verifiedCountEl) verifiedCountEl.textContent = stats.totalVerified;
          if (fakeNewsCountEl) fakeNewsCountEl.textContent = stats.fakeNewsCount;
          
          // Update dashboard stats if those elements exist
          const totalVerifiedEl = document.getElementById("totalVerified");
          const totalFeedbackEl = document.getElementById("totalFeedback");
          
          if (totalVerifiedEl) totalVerifiedEl.textContent = stats.totalVerified;
          if (totalFeedbackEl) totalFeedbackEl.textContent = stats.feedbackCount;
          
          // Update pagination controls
          updatePaginationControls(stats.currentPage || currentChecksPage, stats.totalPages || 1);
          
          // Update recent checks list
          updateRecentChecks(stats.recentChecks || []);
      } catch (error) {
          console.error("Error loading statistics:", error);
          // Show error message in stats
          const verifiedCountEl = document.getElementById("verifiedCount");
          const fakeNewsCountEl = document.getElementById("fakeNewsCount");
          
          if (verifiedCountEl) verifiedCountEl.textContent = "Error";
          if (fakeNewsCountEl) fakeNewsCountEl.textContent = "Error";
      }
  }

  // Store local stats for non-authenticated users
  function saveLocalStats(verified, fake, feedback) {
      localStorage.setItem('verifiedCount', verified);
      localStorage.setItem('fakeNewsCount', fake);
      localStorage.setItem('feedbackCount', feedback);
  }

  // Function to update local stats after news analysis for demo purposes
  function updateLocalStats(isFake) {
      if (!getToken()) {
          const verified = parseInt(localStorage.getItem('verifiedCount') || '0') + 1;
          const fake = parseInt(localStorage.getItem('fakeNewsCount') || '0') + (isFake ? 1 : 0);
          const feedback = parseInt(localStorage.getItem('feedbackCount') || '0');
          
          saveLocalStats(verified, fake, feedback);
      }
  }

  // Add pagination event listeners
  document.getElementById("prevChecksPage").addEventListener("click", () => {
      if (currentChecksPage > 1) {
          currentChecksPage--;
          loadStatistics();
      }
  });

  document.getElementById("nextChecksPage").addEventListener("click", () => {
      currentChecksPage++;
      loadStatistics();
  });

  // Add event listener for closing detail view
  document.getElementById("closeDetailView").addEventListener("click", () => {
      document.getElementById("checkDetailView").style.display = "none";
  });

  // Initialize UI on page load
  setTimeout(() => {
      checkFeedbackState();
      loadStatistics();
      
      // Load user data if authenticated
      if (getToken()) {
          loadUserData();
      }
  }, 500);
});