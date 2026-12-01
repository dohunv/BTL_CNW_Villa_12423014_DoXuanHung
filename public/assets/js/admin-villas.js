document.addEventListener("DOMContentLoaded", async function () {
  let villasData = [];

  try {
    const response = await fetch("/admin/api/villas");
    const result = await response.json();

    if (result.success) {
      villasData = result.villas;
    }
  } catch (error) {
    console.error("Lỗi lấy dữ liệu villa:", error);
  }

  const villaSearchInput = document.getElementById("villaSearchInput");
  const villaRows = document.querySelectorAll(".villa-row");
  const modalOverlay = document.getElementById("villaModalOverlay");
  const closeBtn = document.getElementById("closeVillaModalBtn");
  const cancelBtn = document.getElementById("cancelVillaModalBtn");
  const imageInput = document.getElementById("modal_main_image_input");
  const imagePreview = document.getElementById("modal_main_image_preview");
  const editForm = document.getElementById("villaDetailForm");
  const editError = document.getElementById("villaEditError");
  editForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = editForm.querySelector("button[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    editError.hidden = true;
    try {
      const response = await fetch(editForm.action, {
        method: "POST", headers: { Accept: "application/json" }, body: new FormData(editForm)
      });
      if (response.redirected) return window.location.assign(response.url);
      const result = await response.json();
      if (response.ok) return window.location.assign(result.redirect);
      editError.textContent = result.message || "Chưa lưu được thay đổi.";
      editForm.elements.namedItem(result.field)?.focus();
    } catch {
      editError.textContent = "Chưa xác nhận được kết quả lưu. Vui lòng kiểm tra lại danh sách villa.";
    } finally {
      button.disabled = false;
    }
    editError.hidden = false;
    editError.scrollIntoView({ block: "nearest" });
  });

  // ==========================
  // ĐỊA CHỈ SAU SÁP NHẬP
  // Tỉnh/Thành phố -> Xã/Phường/Đặc khu -> Địa chỉ chi tiết
  // ==========================

  const provinceSelect = document.getElementById("provinceSelect");
  const wardSelect = document.getElementById("wardSelect");
  const detailAddressInput = document.getElementById("detailAddressInput");

  const modalLocationInput = document.getElementById("modal_location");
  const modalAddressInput = document.getElementById("modal_address");

  let provinceData = [];
  let editingVilla;
  let wardRequest = 0;

  async function loadProvincesAfterMerge() {
    if (!provinceSelect) return;

    try {
      provinceSelect.innerHTML = `<option value="">-- Đang tải tỉnh / thành phố --</option>`;

      const response = await fetch("https://provinces.open-api.vn/api/v2/p/");
      const provinces = await response.json();

      provinceData = Array.isArray(provinces) ? provinces : [];

      provinceSelect.innerHTML = `<option value="">-- Chọn tỉnh / thành phố --</option>`;

      provinceData.forEach(function (province) {
        const option = document.createElement("option");

        option.value = province.code;
        option.textContent = province.name;
        option.dataset.name = province.name;

        provinceSelect.appendChild(option);
      });
    } catch (error) {
      console.error("Lỗi tải danh sách tỉnh/thành sau sáp nhập:", error);

      provinceSelect.innerHTML = `<option value="">-- Không tải được dữ liệu --</option>`;
    }
  }

  async function loadWardsAfterMerge(provinceCode) {
    if (!wardSelect) return;
    const request = ++wardRequest;

    wardSelect.innerHTML = `<option value="">-- Chọn xã / phường / đặc khu --</option>`;
    wardSelect.disabled = true;

    updateFullAddressAfterMerge();
    if (!provinceCode) return;

    try {
      wardSelect.innerHTML = `<option value="">-- Đang tải xã / phường --</option>`;

      const response = await fetch(
        `https://provinces.open-api.vn/api/v2/p/${provinceCode}?depth=2`
      );

      const province = await response.json();
      if (request !== wardRequest) return;
      const wards = province.wards || [];

      wardSelect.innerHTML = `<option value="">-- Chọn xã / phường / đặc khu --</option>`;

      wards.forEach(function (ward) {
        const option = document.createElement("option");

        option.value = ward.code;
        option.textContent = ward.name;
        option.dataset.name = ward.name;

        wardSelect.appendChild(option);
      });

      wardSelect.disabled = false;
    } catch (error) {
      if (request !== wardRequest) return;
      console.error("Lỗi tải danh sách xã/phường sau sáp nhập:", error);

      wardSelect.innerHTML = `<option value="">-- Không tải được dữ liệu --</option>`;
      wardSelect.disabled = true;
    }

    updateFullAddressAfterMerge();
  }

  function updateFullAddressAfterMerge() {
    if (!editingVilla) return;

    const provinceName =
      provinceSelect.options[provinceSelect.selectedIndex]?.dataset.name || "";

    const wardName =
      wardSelect.options[wardSelect.selectedIndex]?.dataset.name || "";

    const detailAddress = detailAddressInput.value.trim();

    modalLocationInput.value = provinceName || editingVilla.location || "";
    modalLocationInput.disabled = !provinceName;

    const addressParts = [
      detailAddress,
      wardName,
      provinceName
    ].filter(Boolean);

    modalAddressInput.value = addressParts.join(", ") || editingVilla.address || "";
    modalAddressInput.disabled = !provinceName && !detailAddress;

    setText("modal_preview_location", modalLocationInput.value || modalAddressInput.value || "---");
  }

  function resetAddressSelects() {
    wardRequest++;
    if (provinceSelect) {
      provinceSelect.value = "";
    }

    if (wardSelect) {
      wardSelect.innerHTML = `<option value="">-- Chọn xã / phường / đặc khu --</option>`;
      wardSelect.disabled = true;
    }

    if (detailAddressInput) {
      detailAddressInput.value = "";
    }
  }

  function setOldAddressForEdit(villa) {
    const oldLocationText = document.getElementById("oldLocationText");
    const oldAddressText = document.getElementById("oldAddressText");

    if (oldLocationText) {
      oldLocationText.innerText = villa.location || "Chưa có địa điểm";
    }

    if (oldAddressText) {
      oldAddressText.innerText = villa.address || "Chưa có địa chỉ";
    }
  }

  if (provinceSelect && wardSelect && detailAddressInput) {
    loadProvincesAfterMerge();

    provinceSelect.addEventListener("change", function () {
      loadWardsAfterMerge(this.value);
    });

    wardSelect.addEventListener("change", updateFullAddressAfterMerge);
    detailAddressInput.addEventListener("input", updateFullAddressAfterMerge);
  }

  // ==========================
  // PREVIEW ẢNH
  // ==========================

  if (imageInput && imagePreview) {
    imageInput.addEventListener("change", function () {
      const file = this.files[0];

      if (file) {
        imagePreview.src = URL.createObjectURL(file);
      }
    });
  }

  // ==========================
  // TÌM KIẾM VILLA
  // ==========================

  if (villaSearchInput) {
    villaSearchInput.addEventListener("input", function () {
      const keyword = this.value.toLowerCase().trim();

      villaRows.forEach(function (row) {
        const text = row.getAttribute("data-search") || "";
        row.style.display = text.includes(keyword) ? "" : "none";
      });
    });
  }

  // ==========================
  // Mở chi tiết bằng chuột, cảm ứng hoặc nút tên villa trên bàn phím.
  // ==========================

  villaRows.forEach(function (row) {
    row.addEventListener("click", function (event) {
      if (event.target.closest("form")) return;
      const villaId = this.getAttribute("data-id");
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !villasData.length) return;
      event.preventDefault();
      openVillaModal(villaId);
    });
  });

  if (closeBtn) {
    closeBtn.addEventListener("click", closeVillaModal);
  }

  if (cancelBtn) {
    cancelBtn.addEventListener("click", closeVillaModal);
  }

  if (modalOverlay) {
    modalOverlay.addEventListener("click", function (event) {
      if (event.target === modalOverlay) {
        closeVillaModal();
      }
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeVillaModal();
    }
  });

  // ==========================
  // MỞ MODAL SỬA VILLA
  // ==========================

  function openVillaModal(villaId) {
    const villa = villasData.find(function (item) {
      return Number(item.id) === Number(villaId);
    });

    if (!villa) {
      alert("Không tìm thấy dữ liệu villa");
      return;
    }

    const form = document.getElementById("villaDetailForm");

    if (!form) return;
    form.action = `/admin/villas/edit/${villa.id}`;
    editError.hidden = true;
    form.querySelectorAll('input[type="file"]').forEach(input => { input.value = ""; });

    editingVilla = villa;
    resetAddressSelects();

    setText("modalVillaTitle", villa.name || "Chi tiết villa");
    setText("modalVillaSubTitle", `Mã villa: VILLA${String(villa.id).padStart(3, "0")}`);

    setValue("modal_villa_code", `VILLA${String(villa.id).padStart(3, "0")}`);
    setValue("modal_status", villa.status || "available");
    setValue("modal_name", villa.name || "");
    setValue("modal_slug", villa.slug || "");
    setValue("modal_type_id", villa.type_id || "");
    setValue("modal_price_per_night", villa.price_per_night || 0);
    setValue("modal_weekend_price", villa.weekend_price ?? "");

    updateFullAddressAfterMerge();

    setOldAddressForEdit(villa);

    setValue("modal_max_guests", villa.max_guests ?? 1);
    setValue("modal_area", villa.area || "");
    setValue("modal_bedrooms", villa.bedrooms || 0);
    setValue("modal_bathrooms", villa.bathrooms || 0);
    setValue("modal_is_featured", villa.is_featured ? "1" : "0");
    setValue("modal_description", villa.description || "");
    setValue("modal_rules", villa.rules || "");

    if (imagePreview) {
      let imagePath = villa.main_image || "/assets/images/property-01.jpg";

      if (imagePath && !imagePath.startsWith("/") && !imagePath.startsWith("http")) {
        imagePath = "/assets/images/" + imagePath;
      }

      imagePreview.src = imagePath;
      imagePreview.alt = villa.name || "Ảnh villa";
    }

    setText("modal_preview_name", villa.name || "---");
    setText("modal_preview_type", villa.type_name || "Chưa phân loại");
    setText("modal_preview_location", villa.location || villa.address || "---");

    const priceText = villa.price_per_night
      ? Number(villa.price_per_night).toLocaleString("vi-VN") + " đ / đêm"
      : "---";

    setText("modal_preview_price", priceText);

    // Hiển thị danh sách ảnh villa bên dưới ảnh chính
    renderVillaGallery(villa);

    if (modalOverlay) {
      modalOverlay.classList.add("active");
    }
  }

  function closeVillaModal() {
    if (modalOverlay) {
      modalOverlay.classList.remove("active");
    }
  }

  function setValue(id, value) {
    const element = document.getElementById(id);

    if (element) {
      element.value = value;
    }
  }

  function setText(id, value) {
    const element = document.getElementById(id);

    if (element) {
      element.innerText = value;
    }
  }
  // ==========================
// DANH SÁCH ẢNH VILLA
// ==========================

let currentGalleryImages = [];
let currentGalleryIndex = 0;

function normalizeImagePath(imagePath) {
  if (!imagePath) return "";

  if (imagePath.startsWith("/") || imagePath.startsWith("http")) {
    return imagePath;
  }

  return "/assets/images/" + imagePath;
}

function getVillaImages(villa) {
  const images = [];

  if (villa.main_image) {
    images.push(normalizeImagePath(villa.main_image));
  }

  if (villa.gallery_images) {
    const gallery = String(villa.gallery_images)
      .split("||")
      .filter(Boolean)
      .map(normalizeImagePath);

    gallery.forEach(function (image) {
      images.push(image);
    });
  }

  return [...new Set(images)];
}

function renderVillaGallery(villa) {
  const galleryBox = document.getElementById("villaGalleryPreview");

  if (!galleryBox) return;

  const images = getVillaImages(villa);

  galleryBox.innerHTML = "";

  if (images.length === 0) {
    galleryBox.innerHTML = `<p class="empty-gallery-text">Chưa có danh sách ảnh.</p>`;
    return;
  }

  const visibleImages = images.slice(0, 3);

  visibleImages.forEach(function (image, index) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "villa-gallery-thumb";
    item.innerHTML = `<img src="${image}" alt="Villa image">`;

    item.addEventListener("click", function () {
      openVillaGallery(images, index);
    });

    galleryBox.appendChild(item);
  });

  if (images.length > 3) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "villa-gallery-more";
    moreBtn.textContent = "+" + (images.length - 3) + " ảnh";

    moreBtn.addEventListener("click", function () {
      openVillaGallery(images, 3);
    });

    galleryBox.appendChild(moreBtn);
  }
}

function openVillaGallery(images, startIndex) {
  const modal = document.getElementById("villaGalleryModal");

  currentGalleryImages = images;
  currentGalleryIndex = startIndex || 0;

  updateGalleryImage();

  if (modal) {
    modal.classList.add("active");
  }
}

function closeVillaGallery() {
  const modal = document.getElementById("villaGalleryModal");

  if (modal) {
    modal.classList.remove("active");
  }
}

function updateGalleryImage() {
  const img = document.getElementById("villaGalleryLargeImage");
  const counter = document.getElementById("villaGalleryCounter");

  if (!img || currentGalleryImages.length === 0) return;

  img.src = currentGalleryImages[currentGalleryIndex];

  if (counter) {
    counter.textContent = (currentGalleryIndex + 1) + " / " + currentGalleryImages.length;
  }
}

const galleryCloseBtn = document.getElementById("villaGalleryClose");
const galleryPrevBtn = document.getElementById("villaGalleryPrev");
const galleryNextBtn = document.getElementById("villaGalleryNext");
const galleryModal = document.getElementById("villaGalleryModal");

if (galleryCloseBtn) {
  galleryCloseBtn.addEventListener("click", closeVillaGallery);
}

if (galleryPrevBtn) {
  galleryPrevBtn.addEventListener("click", function () {
    if (currentGalleryImages.length === 0) return;

    currentGalleryIndex =
      (currentGalleryIndex - 1 + currentGalleryImages.length) %
      currentGalleryImages.length;

    updateGalleryImage();
  });
}

if (galleryNextBtn) {
  galleryNextBtn.addEventListener("click", function () {
    if (currentGalleryImages.length === 0) return;

    currentGalleryIndex =
      (currentGalleryIndex + 1) %
      currentGalleryImages.length;

    updateGalleryImage();
  });
}

if (galleryModal) {
  galleryModal.addEventListener("click", function (event) {
    if (event.target === galleryModal) {
      closeVillaGallery();
    }
  });
}
});
