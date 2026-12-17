// Заявки отправляются на серверную функцию /api/ariza (относительный адрес:
// работает и локально, и на Vercel). Секретные ключи хранятся только на сервере.
const API_URL = "/api/ariza";

document.addEventListener("DOMContentLoaded", () => {
  initYear();
  initMobileNav();
  initCourseFilters();
  initCourseSelection();
  initPrivacyModal();
  initQuickForm();
  initLeadForm();
});

function initYear() {
  const yearEl = document.getElementById("currentYear");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
}

function initMobileNav() {
  const burgerBtn = document.getElementById("burgerBtn");
  const mainNav = document.getElementById("mainNav");
  if (!burgerBtn || !mainNav) return;

  const setOpen = (isOpen) => {
    mainNav.classList.toggle("is-open", isOpen);
    burgerBtn.setAttribute("aria-expanded", String(isOpen));
    burgerBtn.setAttribute("aria-label", isOpen ? "Закрыть меню" : "Открыть меню");
  };
  const closeMenu = () => setOpen(false);

  burgerBtn.addEventListener("click", () => {
    setOpen(!mainNav.classList.contains("is-open"));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  document.addEventListener("click", (event) => {
    if (!mainNav.contains(event.target) && !burgerBtn.contains(event.target)) closeMenu();
  });

  mainNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });
}

function initCourseFilters() {
  const filterButtons = document.querySelectorAll(".filter-btn");
  const courseCards = document.querySelectorAll(".course-card");
  if (!filterButtons.length || !courseCards.length) return;

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const selected = button.dataset.filter || "all";

      filterButtons.forEach((btn) => btn.classList.remove("is-active"));
      button.classList.add("is-active");

      courseCards.forEach((card) => {
        const match = selected === "all" || card.dataset.category === selected;
        card.hidden = !match;
      });
    });
  });
}

function initCourseSelection() {
  const selectButtons = document.querySelectorAll(".js-select-course");
  const courseSelect = document.getElementById("courseSelect");
  const contactSection = document.getElementById("ariza");
  const fullNameInput = document.getElementById("fullName");
  const leadForm = document.getElementById("leadForm");
  const leadSuccess = document.getElementById("leadSuccess");

  if (!selectButtons.length || !courseSelect || !contactSection) return;

  selectButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const courseName = button.dataset.course;

      // Если форма уже была отправлена, снова показываем её для новой заявки
      if (leadForm && leadSuccess && leadForm.hidden) {
        leadForm.hidden = false;
        leadSuccess.hidden = true;
      }

      if (courseName) {
        const optionExists = Array.from(courseSelect.options).some(
          (opt) => opt.value === courseName
        );
        if (optionExists) {
          courseSelect.value = courseName;
        }
      }

      contactSection.scrollIntoView({ behavior: "smooth", block: "start" });
      if (fullNameInput) {
        setTimeout(() => fullNameInput.focus({ preventScroll: true }), 400);
      }
    });
  });
}

function initPrivacyModal() {
  const modal = document.getElementById("privacyModal");
  const openButtons = [
    document.getElementById("openPrivacyBtn"),
    document.getElementById("footerPrivacyBtn"),
  ].filter(Boolean);

  if (!modal || !openButtons.length) return;

  const closeModal = () => {
    modal.hidden = true;
    document.body.style.overflow = "";
  };

  const openModal = () => {
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  };

  openButtons.forEach((btn) => btn.addEventListener("click", openModal));

  modal.querySelectorAll("[data-close-modal]").forEach((el) => {
    el.addEventListener("click", closeModal);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) {
      closeModal();
    }
  });
}

function initQuickForm() {
  const form = document.getElementById("quickForm");
  const nameInput = document.getElementById("quickName");
  const contactInput = document.getElementById("quickPhone");
  const messageEl = document.getElementById("quickFormMessage");
  if (!form || !nameInput || !contactInput || !messageEl) return;

  const setStatus = (text, state) => {
    messageEl.textContent = text;
    messageEl.classList.remove("is-success", "is-error");
    if (state) {
      messageEl.classList.add(state);
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = nameInput.value.trim();
    const contact = contactInput.value.trim();

    if (name.length < 2) {
      setStatus("Пожалуйста, укажите имя (минимум 2 символа).", "is-error");
      nameInput.focus();
      return;
    }

    if (!isValidQuickContact(contact)) {
      setStatus("Укажите корректный телефон или @username в Telegram.", "is-error");
      contactInput.focus();
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      await submitLead({
        source: "Быстрая форма (первый экран)",
        name,
        phone: contact,
        course: "Подобрать программу на консультации",
      });
      form.reset();
      setStatus("Заявка принята! Мы скоро свяжемся с вами.", "is-success");
    } catch (error) {
      console.error(error);
      setStatus("Не удалось отправить заявку. Попробуйте ещё раз.", "is-error");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

function initLeadForm() {
  const form = document.getElementById("leadForm");
  const successBox = document.getElementById("leadSuccess");
  const summaryEl = document.getElementById("leadSuccessSummary");
  const resetBtn = document.getElementById("resetLeadBtn");
  const submitBtn = document.getElementById("submitLeadBtn");

  if (!form || !successBox || !summaryEl) return;

  const fields = {
    fullName: document.getElementById("fullName"),
    phone: document.getElementById("phone"),
    email: document.getElementById("email"),
    preferredChannel: document.getElementById("preferredChannel"),
    courseSelect: document.getElementById("courseSelect"),
    studyFormat: document.getElementById("studyFormat"),
    comment: document.getElementById("comment"),
    consent: document.getElementById("consent"),
  };

  const setFieldError = (fieldKey, message) => {
    const errorEl = form.querySelector(`[data-error-for="${fieldKey}"]`);
    const inputEl = fields[fieldKey];
    if (errorEl) errorEl.textContent = message;
    if (inputEl && inputEl.type !== "checkbox") {
      inputEl.classList.toggle("is-invalid", Boolean(message));
    }
  };

  ["fullName", "phone", "consent"].forEach((key) => {
    const input = fields[key];
    if (!input) return;
    const eventName = input.type === "checkbox" ? "change" : "input";
    input.addEventListener(eventName, () => setFieldError(key, ""));
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const fullName = fields.fullName.value.trim();
    const phone = fields.phone.value.trim();
    const contactExtra = fields.email.value.trim();
    const preferredChannel = fields.preferredChannel.value;
    const course = fields.courseSelect.value;
    const format = fields.studyFormat.value;
    const comment = fields.comment.value.trim();
    const consent = fields.consent.checked;

    let hasError = false;

    if (fullName.length < 2) {
      setFieldError("fullName", "Введите имя (минимум 2 символа).");
      hasError = true;
    }

    if (!isValidPhone(phone)) {
      setFieldError("phone", "Введите корректный номер телефона (минимум 10 цифр).");
      hasError = true;
    }

    if (!consent) {
      setFieldError("consent", "Необходимо согласие на обработку контактных данных.");
      hasError = true;
    }

    if (hasError) return;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Отправка...";
    }

    const payload = {
      source: "Основная форма заявки",
      name: fullName,
      phone,
      contactExtra,
      preferredChannel,
      course,
      format,
      comment,
    };

    try {
      await submitLead(payload);
      form.hidden = true;
      successBox.hidden = false;
      summaryEl.textContent =
        `${fullName}, мы получили вашу заявку по направлению «${course}». ` +
        `Свяжемся с вами через: ${preferredChannel.toLowerCase()} (${phone}).`;
      form.reset();
      fields.consent.checked = true;
    } catch (error) {
      console.error(error);
      setFieldError("phone", "Ошибка отправки. Проверьте подключение и попробуйте снова.");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Отправить заявку";
      }
    }
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      successBox.hidden = true;
      form.hidden = false;
      fields.fullName.focus();
    });
  }
}

function isValidPhone(value) {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function isValidQuickContact(value) {
  if (!value) return false;
  if (value.startsWith("@") && value.length >= 4) return true;
  return isValidPhone(value);
}

async function submitLead(lead) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(lead),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    throw new Error(data.error || `Server error: ${response.status}`);
  }
  return data;
}
