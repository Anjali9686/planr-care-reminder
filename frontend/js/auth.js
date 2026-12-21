(function () {
  const API = window.PlantCareAPI;

  // Redirect already-logged-in users to dashboard
  if (API.getToken()) {
    window.location.href = '/dashboard.html';
    return;
  }

  // Show / hide password toggles
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-password');
      const input = document.getElementById(targetId);
      if (!input) return;
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.textContent = isPassword ? 'Hide' : 'Show';
      btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    });
  });

  function setFieldError(inputEl, errorEl, message) {
    if (!inputEl || !errorEl) return;
    if (message) {
      inputEl.classList.add('is-invalid');
      errorEl.textContent = message;
      errorEl.classList.add('visible');
    } else {
      inputEl.classList.remove('is-invalid');
      errorEl.textContent = '';
      errorEl.classList.remove('visible');
    }
  }

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Login Form
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const emailError = document.getElementById('emailError');
    const passwordError = document.getElementById('passwordError');
    const authAlert = document.getElementById('authAlert');
    const submitBtn = document.getElementById('loginSubmitBtn');
    const fillDemoBtn = document.getElementById('fillDemoBtn');

    if (fillDemoBtn) {
      fillDemoBtn.addEventListener('click', () => {
        emailInput.value = 'demo@plantcare.local';
        passwordInput.value = 'PlantCare123!';
        setFieldError(emailInput, emailError, '');
        setFieldError(passwordInput, passwordError, '');
        API.hideAlert(authAlert);
      });
    }

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      API.hideAlert(authAlert);

      const email = emailInput.value.trim();
      const password = passwordInput.value;
      let valid = true;

      if (!EMAIL_RE.test(email)) {
        setFieldError(emailInput, emailError, 'Please enter a valid email address.');
        valid = false;
      } else {
        setFieldError(emailInput, emailError, '');
      }

      if (!password) {
        setFieldError(passwordInput, passwordError, 'Password is required.');
        valid = false;
      } else {
        setFieldError(passwordInput, passwordError, '');
      }

      if (!valid) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Logging in...';

      try {
        const res = await API.login({ email, password });
        API.setSession(res.token, res.user);
        window.location.href = '/dashboard.html';
      } catch (err) {
        API.showAlert(authAlert, err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Log In';
      }
    });
  }

  // Register Form
  const registerForm = document.getElementById('registerForm');
  if (registerForm) {
    const nameInput = document.getElementById('name');
    const emailInput = document.getElementById('email');
    const timezoneSelect = document.getElementById('timezone');
    const passwordInput = document.getElementById('password');
    const confirmInput = document.getElementById('confirmPassword');

    const nameError = document.getElementById('nameError');
    const emailError = document.getElementById('emailError');
    const passwordError = document.getElementById('passwordError');
    const confirmError = document.getElementById('confirmPasswordError');
    const authAlert = document.getElementById('authAlert');
    const submitBtn = document.getElementById('registerSubmitBtn');

    // Auto-select browser timezone if supported
    try {
      const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detectedTz && timezoneSelect) {
        const exists = Array.from(timezoneSelect.options).some((opt) => opt.value === detectedTz);
        if (!exists) {
          const opt = document.createElement('option');
          opt.value = detectedTz;
          opt.textContent = `${detectedTz} (Detected)`;
          timezoneSelect.prepend(opt);
        }
        timezoneSelect.value = detectedTz;
      }
    } catch {
      // Keep default timezone option
    }

    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      API.hideAlert(authAlert);

      const name = nameInput.value.trim();
      const email = emailInput.value.trim();
      const timezone = timezoneSelect ? timezoneSelect.value : 'Asia/Kolkata';
      const password = passwordInput.value;
      const confirmPassword = confirmInput.value;
      let valid = true;

      if (name.length < 2) {
        setFieldError(nameInput, nameError, 'Full name must be at least 2 characters.');
        valid = false;
      } else {
        setFieldError(nameInput, nameError, '');
      }

      if (!EMAIL_RE.test(email)) {
        setFieldError(emailInput, emailError, 'Please enter a valid email address.');
        valid = false;
      } else {
        setFieldError(emailInput, emailError, '');
      }

      if (password.length < 6) {
        setFieldError(passwordInput, passwordError, 'Password must be at least 6 characters.');
        valid = false;
      } else {
        setFieldError(passwordInput, passwordError, '');
      }

      if (confirmPassword !== password) {
        setFieldError(confirmInput, confirmError, 'Passwords do not match.');
        valid = false;
      } else {
        setFieldError(confirmInput, confirmError, '');
      }

      if (!valid) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating account...';

      try {
        const res = await API.register({
          name,
          email,
          password,
          confirmPassword,
          timezone
        });
        API.setSession(res.token, res.user);
        window.location.href = '/dashboard.html';
      } catch (err) {
        API.showAlert(authAlert, err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Account';
      }
    });
  }
})();
