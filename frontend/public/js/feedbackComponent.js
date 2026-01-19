// frontend/public/js/feedbackComponent.js
class FeedbackComponent {
  constructor(containerId, newsContent, detectionResult) {
    this.container = document.getElementById(containerId);
    this.newsContent = newsContent;
    this.detectionResult = detectionResult;
    this.init();
  }
  
  init() {
    // Create feedback form HTML
    const html = `
      <div class="feedback-container">
        <h3>How accurate was our analysis?</h3>
        <div class="feedback-options">
          <button class="feedback-btn" data-value="Fake">This is fake news</button>
          <button class="feedback-btn" data-value="Real">This is real news</button>
          <button class="feedback-btn" data-value="Unsure">I'm not sure</button>
        </div>
        
        <div class="feedback-details" style="display: none;">
          <div class="form-group">
            <label for="feedback-explanation">Why do you think so? (Optional)</label>
            <textarea id="feedback-explanation" rows="3" placeholder="Please explain your reasoning..."></textarea>
          </div>
          
          <div class="form-group">
            <label for="feedback-sources">Any sources to verify? (Optional)</label>
            <input type="text" id="feedback-sources" placeholder="URLs separated by commas">
          </div>
          
          <button id="submit-feedback" class="primary-btn">Submit Feedback</button>
        </div>
        
        <div id="feedback-message" class="feedback-message"></div>
      </div>
    `;
    
    this.container.innerHTML = html;
    
    // Add event listeners
    const feedbackBtns = this.container.querySelectorAll('.feedback-btn');
    feedbackBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        // Unhighlight all buttons
        feedbackBtns.forEach(b => b.classList.remove('selected'));
        
        // Highlight selected button
        btn.classList.add('selected');
        
        // Show details section
        this.container.querySelector('.feedback-details').style.display = 'block';
        
        // Store selected verdict
        this.selectedVerdict = btn.dataset.value;
      });
    });
    
    // Submit button
    const submitBtn = this.container.querySelector('#submit-feedback');
    submitBtn.addEventListener('click', () => this.submitFeedback());
  }
  
  async submitFeedback() {
    const messageElement = this.container.querySelector('#feedback-message');
    
    if (!this.selectedVerdict) {
      messageElement.textContent = 'Please select whether this is fake or real news.';
      messageElement.className = 'feedback-message error';
      return;
    }
    
    const explanation = this.container.querySelector('#feedback-explanation').value;
    const sourcesInput = this.container.querySelector('#feedback-sources').value;
    const sourceUrls = sourcesInput ? sourcesInput.split(',').map(url => url.trim()) : [];
    
    try {
      const response = await fetch('/api/feedback/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          newsContent: this.newsContent,
          modelVerdict: this.detectionResult.isFake ? 'Fake' : 'Real',
          userVerdict: this.selectedVerdict,
          confidence: this.detectionResult.confidence,
          explanation,
          sourceUrls
        })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        messageElement.textContent = 'Thank you for your feedback! It helps us improve our system.';
        messageElement.className = 'feedback-message success';
        
        // Disable form
        this.container.querySelectorAll('button, textarea, input').forEach(el => {
          el.disabled = true;
        });
        
        // Track disagreement
        if (this.selectedVerdict !== (this.detectionResult.isFake ? 'Fake' : 'Real') && 
            this.selectedVerdict !== 'Unsure') {
          console.log('Detected disagreement - this will help improve our model');
        }
      } else {
        messageElement.textContent = data.message || 'Error submitting feedback';
        messageElement.className = 'feedback-message error';
      }
    } catch (error) {
      console.error('Error submitting feedback:', error);
      messageElement.textContent = 'Error submitting feedback. Please try again.';
      messageElement.className = 'feedback-message error';
    }
  }
}