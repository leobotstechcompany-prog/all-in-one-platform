const feedbackForm = document.getElementById('feedback-form');
const feedbackStatus = document.getElementById('feedback-status');
let feedbackCsrf = '';

function showFeedbackStatus(message, isError = false) {
  feedbackStatus.textContent = message;
  feedbackStatus.classList.toggle('error', isError);
}

async function feedbackRequest(url, options) {
  const response = await fetch(url, options);
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The server returned an unreadable response.');
  }
  if (!response.ok) throw new Error(result.error || 'Feedback could not be submitted.');
  return result;
}

feedbackForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = feedbackForm.querySelector('button[type="submit"]');
  button.disabled = true;
  showFeedbackStatus('Sending your feedback…');
  try {
    if (!feedbackCsrf) {
      const token = await feedbackRequest('feedback-api.php?action=token', { cache: 'no-store' });
      feedbackCsrf = token.csrf;
    }

    const formData = new FormData(feedbackForm);
    const result = await feedbackRequest('feedback-api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        csrf: feedbackCsrf,
        category: formData.get('category'),
        rating: formData.get('rating'),
        message: formData.get('message'),
        email: formData.get('email'),
        website: formData.get('website')
      })
    });
    feedbackForm.reset();
    showFeedbackStatus(result.message);
  } catch (error) {
    showFeedbackStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});
