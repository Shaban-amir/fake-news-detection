document.addEventListener('DOMContentLoaded', function() {
  // Check authentication
  const token = localStorage.getItem('token');
  if (!token) {
    window.location.href = '/login.html?redirect=admin-review.html';
    return;
  }
  
  // Display user info
  displayUserInfo();
  
  // Load pending reviews
  loadPendingReviews();
  
  // Load statistics
  loadDatasetStats();
  
  // Check model status when page loads
  checkModelStatus();
  
  // Set up refresh button
  document.getElementById('refresh-btn').addEventListener('click', function() {
    loadPendingReviews();
    loadDatasetStats();
  });
  
  // Set up retrain button
  document.getElementById('retrain-btn').addEventListener('click', function() {
    triggerModelRetraining();
  });
  
  // Add event listener to check status button
  const checkStatusBtn = document.getElementById('check-status-btn');
  if (checkStatusBtn) {
    checkStatusBtn.addEventListener('click', checkModelStatus);
  }
});
 
async function displayUserInfo() {
  try {
    const token = localStorage.getItem('token');
    const response = await fetch('/api/auth/profile', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to load user info');
    }
    
    const userData = await response.json();
    
    if (!userData.isAdmin) {
      alert('You do not have admin privileges');
      window.location.href = '/dashboard.html';
      return;
    }
    
    const userInfoElement = document.getElementById('user-info');
    
    userInfoElement.innerHTML = `
      <span>Logged in as: <strong>${userData.name || 'Admin User'}</strong> | <a href="/dashboard.html">Dashboard</a> | <a href="#" id="logout-link">Logout</a></span>
    `;
    
    // Add logout handler
    document.getElementById('logout-link').addEventListener('click', function(e) {
      e.preventDefault();
      localStorage.removeItem('token');
      window.location.href = '/login.html';
    });
    
  } catch (error) {
    console.error('Error displaying user info:', error);
    window.location.href = '/login.html';
  }
}
 
async function loadPendingReviews() {
  try {
    const token = localStorage.getItem('token');
    const reviewsList = document.getElementById('reviews-list');
    reviewsList.innerHTML = '<p class="loading-message">Loading pending reviews...</p>';
    
    const response = await fetch('/api/admin/pending-reviews', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (!response.ok) {
      if (response.status === 403) {
        reviewsList.innerHTML = '<p class="error-message">You are not authorized to view this page.</p>';
        return;
      }
      throw new Error(`Failed to load reviews: ${response.statusText}`);
    }
    
    const data = await response.json();
    console.log('Loaded reviews data:', data); // Debug output
    
    if (!data.success || !data.pendingReviews || data.pendingReviews.length === 0) {
      reviewsList.innerHTML = '<p class="no-reviews">No reviews currently pending. Check back later!</p>';
      document.getElementById('pending-count').textContent = "0";
      return;
    }
    
    let reviewsHtml = '';
    data.pendingReviews.forEach(review => {
      // Standardize the review object format
      const reviewItem = {
        id: review._id || review.feedbackId || '',
        modelVerdict: review.modelVerdict || 'Unknown',
        userVerdict: review.userVerdict || 'Unsure',
        confidence: review.confidence || 0,
        content: review.newsContent || '',
        explanation: review.explanation || '',
        date: review.metadata?.timestamp || review.createdAt || new Date()
      };
      
      // Format date
      const formattedDate = new Date(reviewItem.date).toLocaleString();
      
      // Create display content with appropriate truncation
      const displayContent = reviewItem.content.length > 300 
        ? reviewItem.content.substring(0, 300) + '...' 
        : reviewItem.content;
        
      reviewsHtml += `
        <div class="review-item" data-id="${reviewItem.id}">
          <div class="review-header">
            <span class="model-verdict ${reviewItem.modelVerdict.toLowerCase()}">
              Model: ${reviewItem.modelVerdict} ${reviewItem.confidence ? `(${reviewItem.confidence}%)` : ''}
            </span>
            <span class="user-verdict ${reviewItem.userVerdict.toLowerCase()}">
              User: ${reviewItem.userVerdict}
            </span>
          </div>
          
          <div class="review-content">
            <p>${displayContent}</p>
            <button class="view-more-btn">View Full Text</button>
            
            <div class="full-text" style="display: none;">
              <p>${reviewItem.content}</p>
            </div>
          </div>
          
          <div class="review-metadata">
            <span>Submitted: ${formattedDate}</span>
            ${reviewItem.explanation ? `<div class="explanation"><strong>User explanation:</strong> ${reviewItem.explanation}</div>` : ''}
          </div>
          
          <div class="review-actions">
            <div class="verdict-buttons">
              <button class="verdict-btn fake" data-verdict="Fake">Mark as Fake</button>
              <button class="verdict-btn real" data-verdict="Real">Mark as Real</button>
              <button class="verdict-btn skip" data-verdict="Skip">Skip</button>
            </div>
            
            <div class="notes-container">
              <label for="notes-${reviewItem.id}">Expert Notes:</label>
              <textarea id="notes-${reviewItem.id}" placeholder="Add your reasoning here..."></textarea>
            </div>
          </div>
        </div>
      `;
    });
    
    reviewsList.innerHTML = reviewsHtml;
    
    // Update count - Use the count returned from the server rather than just the visible items
    document.getElementById('pending-count').textContent = data.pendingCount || data.pendingReviews.length;
    
    // Add event listeners
    addReviewEventListeners();
    
  } catch (error) {
    console.error('Error loading reviews:', error);
    document.getElementById('reviews-list').innerHTML = 
      `<p class="error-message">Error loading reviews: ${error.message}</p>`;
  }
}
 
// Helper function to add event listeners to review items
function addReviewEventListeners() {
  // Add view more button listeners
  document.querySelectorAll('.view-more-btn').forEach(btn => {
    btn.addEventListener('click', function() {
      const fullText = this.nextElementSibling;
      if (fullText.style.display === 'none') {
        fullText.style.display = 'block';
        this.textContent = 'Hide Full Text';
      } else {
        fullText.style.display = 'none';
        this.textContent = 'View Full Text';
      }
    });
  });
  
  // Add verdict button listeners
  document.querySelectorAll('.verdict-btn').forEach(btn => {
    btn.addEventListener('click', function() {
      const reviewItem = this.closest('.review-item');
      const feedbackId = reviewItem.dataset.id;
      const verdict = this.dataset.verdict;
      const notesId = `notes-${feedbackId}`;
      const notes = document.getElementById(notesId)?.value || '';
      
      submitReview(reviewItem, feedbackId, verdict, notes);
    });
  });
}
 
async function submitReview(reviewItem, feedbackId, verdict, notes) {
  try {
    // If verdict is Skip, just remove the item from the UI
    if (verdict === 'Skip') {
      reviewItem.innerHTML = '<p class="loading-message">Skipped</p>';
      setTimeout(() => {
        reviewItem.remove();
        updatePendingCount();
      }, 1000);
      return;
    }
    
    // Show progress indicator
    reviewItem.innerHTML = '<p class="loading-message">Submitting review...</p>';
    
    const token = localStorage.getItem('token');
    const response = await fetch('/api/admin/submit-review', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        feedbackId,
        expertVerdict: verdict,
        notes: notes
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to submit review');
    }
    
    // Handle success
    reviewItem.innerHTML = `<p class="success-message">Review submitted! Verdict: ${verdict}</p>`;
    setTimeout(() => {
      reviewItem.remove();
      updatePendingCount();
    }, 2000);
    
    // Update statistics
    loadDatasetStats();
    
  } catch (error) {
    console.error('Error submitting review:', error);
    reviewItem.innerHTML = '<p class="error-message">Error submitting review. Please try again.</p>';
    setTimeout(() => {
      loadPendingReviews();
    }, 3000);
  }
}
 
function updatePendingCount() {
  const pendingCount = document.getElementById('pending-count');
  const currentCount = parseInt(pendingCount.textContent);
  if (!isNaN(currentCount) && currentCount > 0) {
    pendingCount.textContent = currentCount - 1;
  }
}
 
async function loadDatasetStats() {
  try {
    const token = localStorage.getItem('token');
    const response = await fetch('/api/admin/dataset-stats', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to load statistics');
    }
    
    const data = await response.json();
    console.log('Loaded statistics:', data); // Add for debugging
    
    // Update UI with statistics
    if (data.success && data.statistics) {
      // Update pending count - use pendingCount directly
      document.getElementById('pending-count').textContent = data.statistics.pendingCount || 0;
      
      // Update model accuracy
      const modelAccuracy = document.getElementById('model-accuracy');
      if (data.statistics.totalCount > 0) {
        const agreementRate = ((data.statistics.totalCount - data.statistics.disagreementCount) / data.statistics.totalCount) * 100;
        modelAccuracy.textContent = `${Math.round(agreementRate)}%`;
      } else {
        modelAccuracy.textContent = 'No data';
      }
      
      // Update active learning count
      document.getElementById('active-learning-count').textContent = data.statistics.activeLearningCount || 0;
    }
  } catch (error) {
    console.error('Error loading statistics:', error);
    document.getElementById('pending-count').textContent = 'Error';
    document.getElementById('model-accuracy').textContent = 'Not available';
    document.getElementById('active-learning-count').textContent = 'Error';
  }
}
 
async function triggerModelRetraining() {
  try {
    // Show progress indicator
    const progressContainer = document.getElementById('progress-container');
    const progressTitle = document.getElementById('progress-title');
    const progressMessage = document.getElementById('progress-message');
    
    progressTitle.textContent = 'Retraining Model';
    progressMessage.textContent = 'This may take several minutes. Please do not close this page.';
    progressContainer.style.display = 'flex';
    
    const button = document.getElementById('retrain-btn');
    const originalText = button.textContent;
    button.textContent = 'Starting...';
    button.disabled = true;
    
    const token = localStorage.getItem('token');
    const response = await fetch('/api/admin/trigger-retraining', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to trigger retraining');
    }
    
    const data = await response.json();
    
    // Update progress indicator
    progressTitle.textContent = 'Retraining Started';
    progressMessage.textContent = 'The retraining process has been started in the background and may take several minutes to complete.';
    
    // Update button state
    button.textContent = 'Training Started';
    
    // Close progress indicator after a delay
    setTimeout(() => {
      progressContainer.style.display = 'none';
      
      // Return to normal state after delay
      setTimeout(() => {
        button.textContent = originalText;
        button.disabled = false;
      }, 3000);
    }, 3000);
    
  } catch (error) {
    console.error('Error triggering retraining:', error);
    
    // Show error in progress indicator
    const progressContainer = document.getElementById('progress-container');
    const progressTitle = document.getElementById('progress-title');
    const progressMessage = document.getElementById('progress-message');
    
    progressTitle.textContent = 'Error';
    progressMessage.textContent = 'Failed to trigger model retraining. Please try again later.';
    
    // Update button state
    document.getElementById('retrain-btn').textContent = 'Error';
    
    // Close progress indicator after a delay
    setTimeout(() => {
      progressContainer.style.display = 'none';
      
      // Return button to normal state
      setTimeout(() => {
        document.getElementById('retrain-btn').textContent = 'Retrain Model';
        document.getElementById('retrain-btn').disabled = false;
      }, 1000);
    }, 3000);
  }
}

// Check model training status
async function checkModelStatus() {
  try {
    const token = localStorage.getItem('token');
    const statusElement = document.getElementById('model-status');
    const originalDatasetElement = document.getElementById('original-dataset-count');
    const feedbackDatasetElement = document.getElementById('feedback-dataset-count');
    
    if (!statusElement) return;
    
    statusElement.textContent = 'Checking status...';
    statusElement.className = 'status-message loading';
    
    // Fetch model status
    const modelResponse = await fetch('/api/admin/model-status', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (!modelResponse.ok) {
      throw new Error('Failed to check model status');
    }
    
    const modelData = await modelResponse.json();
    
    // Fetch dataset info
    const datasetResponse = await fetch('/api/admin/dataset-info', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (!datasetResponse.ok) {
      throw new Error('Failed to check dataset info');
    }
    
    const datasetData = await datasetResponse.json();
    
    // Update UI
    if (modelData.success && modelData.status) {
      if (modelData.status.trained) {
        statusElement.textContent = `Model is trained and ready (${modelData.status.modelCount} model files)`;
        statusElement.className = 'status-message success';
      } else {
        statusElement.textContent = 'Model is NOT trained! Please train before using.';
        statusElement.className = 'status-message error';
      }
    }
    
    if (datasetData.success && datasetData.datasets) {
      const original = datasetData.datasets.original;
      const feedback = datasetData.datasets.feedback;
      
      originalDatasetElement.textContent = `${original.fakeCount} fake + ${original.trueCount} real = ${original.totalCount} total`;
      feedbackDatasetElement.textContent = `${feedback.fakeCount} fake + ${feedback.realCount} real = ${feedback.totalCount} total`;
      
      // Show retrain button if there's feedback data
      if (feedback.totalCount > 0) {
        const retrainBtn = document.getElementById('retrain-btn');
        if (retrainBtn) {
          retrainBtn.style.display = 'inline-block';
          retrainBtn.textContent = `Retrain Model (${feedback.totalCount} new items)`;
        }
      }
    }
    
  } catch (error) {
    console.error('Error checking model status:', error);
    
    const statusElement = document.getElementById('model-status');
    if (statusElement) {
      statusElement.textContent = `Error checking status: ${error.message}`;
      statusElement.className = 'status-message error';
    }
  }
}