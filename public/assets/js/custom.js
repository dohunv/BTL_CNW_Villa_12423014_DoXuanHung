(function ($) {
	
	"use strict";

	const contactForm = document.getElementById("contact-form");
	if (contactForm) {
		contactForm.addEventListener("submit", function (event) {
			for (const field of contactForm.querySelectorAll("input, textarea")) {
				field.value = field.value.trim();
			}
			if (!contactForm.reportValidity()) event.preventDefault();
		});
	}

	// Page loading animation
	$(window).on('load', function() {

        $('#js-preloader').addClass('loaded');

    });


	$(window).scroll(function() {
	  var scroll = $(window).scrollTop();
	  var box = $('.header-text').height();
	  var header = $('header').height();

	  if (scroll >= box - header) {
	    $("header").addClass("background-header");
	  } else {
	    $("header").removeClass("background-header");
	  }
	})

$('.owl-banner').owlCarousel({
  center: true,
  items: 1,
  loop: true,
  nav: true,
  dots: true,
  margin: 30,

  // Tự động chuyển banner
  autoplay: true,
  autoplayTimeout: 4000,
  autoplayHoverPause: true,
  smartSpeed: 900,

  navText: [
    '<i class="fa fa-angle-left" aria-hidden="true"></i>',
    '<i class="fa fa-angle-right" aria-hidden="true"></i>'
  ],

  responsive: {
    992: {
      items: 1
    },
    1200: {
      items: 1
    }
  }
});
	window.matchMedia("(max-width: 767px)").addEventListener("change", function () {
		$('.menu-trigger').removeClass('active');
		$('.header-area .nav').stop(true, true).css('display', '');
	});

	const elem = document.querySelector('.properties-box');
	const filtersElem = document.querySelector('.properties-filter');
	if (elem) {
		const rdn_events_list = new Isotope(elem, {
			itemSelector: '.properties-items',
			layoutMode: 'masonry'
		});
		if (filtersElem) {
			filtersElem.addEventListener('click', function(event) {
				if (!matchesSelector(event.target, 'a')) {
					return;
				}
				const filterValue = event.target.getAttribute('data-filter');
				rdn_events_list.arrange({
					filter: filterValue
				});
				filtersElem.querySelector('.is_active').classList.remove('is_active');
				event.target.classList.add('is_active');
				event.preventDefault();
			});
		}
	}


	// Menu Dropdown Toggle
	if($('.menu-trigger').length){
		$(".menu-trigger").on('click', function() {	
			$(this).toggleClass('active');
			$('.header-area .nav').slideToggle(200);
		});
	}


	// Menu elevator animation
	$('.scroll-to-section a[href*=\\#]:not([href=\\#])').on('click', function() {
		if (location.pathname.replace(/^\//,'') == this.pathname.replace(/^\//,'') && location.hostname == this.hostname) {
			var target = $(this.hash);
			target = target.length ? target : $('[name=' + this.hash.slice(1) +']');
			if (target.length) {
				var width = $(window).width();
				if(width < 991) {
					$('.menu-trigger').removeClass('active');
					$('.header-area .nav').slideUp(200);	
				}				
				$('html,body').animate({
					scrollTop: (target.offset().top) - 80
				}, 700);
				return false;
			}
		}
	});


	// Page loading animation
	$(window).on('load', function() {
		if($('.cover').length){
			$('.cover').parallax({
				imageSrc: $('.cover').data('image'),
				zIndex: '1'
			});
		}

		$("#preloader").animate({
			'opacity': '0'
		}, 600, function(){
			setTimeout(function(){
				$("#preloader").css("visibility", "hidden").fadeOut();
			}, 300);
		});
	});
    


})(window.jQuery);

document.addEventListener("DOMContentLoaded", function () {
  const openBtn = document.getElementById("openLoginPopup");
  const closeBtn = document.getElementById("closeLoginPopup");
  const popupBox = document.getElementById("loginPopupBox");
  const overlay = document.getElementById("loginPopupOverlay");

  if (openBtn && closeBtn && popupBox && overlay) {
    openBtn.addEventListener("click", function () {
      popupBox.classList.add("active");
      overlay.classList.add("active");
    });

    closeBtn.addEventListener("click", function () {
      popupBox.classList.remove("active");
      overlay.classList.remove("active");
    });

    overlay.addEventListener("click", function () {
      popupBox.classList.remove("active");
      overlay.classList.remove("active");
    });
  }
});
document.addEventListener("DOMContentLoaded", function () {
  const userBtn = document.getElementById("userDropdownBtn");
  const userMenu = document.getElementById("userDropdownMenu");

  if (userBtn && userMenu) {
    userBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      userBtn.setAttribute("aria-expanded", String(userMenu.classList.toggle("active")));
    });

    userMenu.addEventListener("click", function (e) {
      e.stopPropagation();
    });

    document.addEventListener("click", function () {
      userMenu.classList.remove("active");
      userBtn.setAttribute("aria-expanded","false");
    });
  }
});
