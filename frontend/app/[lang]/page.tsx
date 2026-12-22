import type { Metadata } from 'next'
import Header from '@/components/Header'
import { isLang, localizePath, pageAlternates, type Lang } from '@/lib/i18n'
import { getDictionary } from '@/lib/dictionaries'
import Footer from '@/components/Footer'
import PackageCard from '@/components/PackageCard'
import HeroSlider from '@/components/HeroSlider'
import GallerySlider from '@/components/GallerySlider'
import ToursHomeSlider from '@/components/ToursHomeSlider'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { fetchHome, fetchHomeHeroSlides, fetchDestinationsForHome, fetchPackages, fetchSeasonsForHome, fetchAdventuresForHome, parseHomeServices, parseHomeTestimonial, parseHomeGallery, GALLERY_FALLBACK_IMAGES, getTourDetailHref, getPackageDetailHref, tourCardSubtitle, type AdaptedDestination, type AdaptedHomeService, type AdaptedSeason } from '@/lib/strapi'
import { cloudinaryWidth } from '@/lib/cloudinary'

// 24 h, igual que STRAPI_REVALIDATE_SECONDS (Next pide un literal aquí)
export const revalidate = 86400

/** Título y descripción vienen del layout; aquí solo la canónica y su versión en el otro idioma. */
export function generateMetadata({ params }: { params: { lang: Lang } }): Metadata {
  return { alternates: pageAlternates(params.lang, '/') }
}

export default async function Home({ params }: { params: { lang: Lang } }) {
  // Next también ejecuta esta página cuando el layout ya respondió 404 (p. ej. /env.js o /favicon.png de bots,
  // que llegan aquí como si fueran el idioma); sin esto falla con un 500 al leer el diccionario
  if (!isLang(params.lang)) notFound()
  const { lang } = params
  const to = (path: string) => localizePath(lang, path)
  const dict = getDictionary(lang)
  const h = dict.home
  const c = dict.common
  const cards = dict.cards
  let heroSlides: Awaited<ReturnType<typeof fetchHomeHeroSlides>> = []
  let destinations: AdaptedDestination[] = []
  let packages: AdaptedDestination[] = []
  let services: AdaptedHomeService[] = []
  let testimonial: Awaited<ReturnType<typeof parseHomeTestimonial>> = null
  let galleryImages: string[] = []
  let seasons: AdaptedSeason[] = []
  let adventures: AdaptedSeason[] = []
  let hasHeroFromStrapi = false

  try {
    // Obtener heroSlides (Página Principal - Carrusel), services y testimonial desde home
    const response = await fetchHome(lang)
    const home = response?.data || {}

    heroSlides = await fetchHomeHeroSlides(home as Record<string, unknown>)
    hasHeroFromStrapi = heroSlides.length > 0

    services = parseHomeServices(home)
    testimonial = parseHomeTestimonial(home)
    galleryImages = parseHomeGallery(home)

    destinations = (await fetchDestinationsForHome(lang)).filter(
      (d) => (d.badge || '') !== 'oculto'
    )
    packages = (await fetchPackages(lang)).filter(
      (pkg) => (pkg.badge || '') !== 'oculto'
    )
    seasons = await fetchSeasonsForHome(lang)
    adventures = await fetchAdventuresForHome(lang)
  } catch (error) {
    console.error('Error fetching data from Strapi:', error)
    // Se relanza para que Next conserve la última versión buena en vez de guardar la página vacía
    throw error
  }

  // Si no hay datos de Strapi para las secciones principales, mostrar la página de mantenimiento.
  // No usar hasHomeData: Strapi puede devolver un documento con solo metadata (sin hero, services, etc.).
  const hasAnyContent =
    hasHeroFromStrapi ||
    packages.length > 0 ||
    destinations.length > 0 ||
    services.length > 0 ||
    testimonial != null ||
    seasons.length > 0 ||
    galleryImages.length > 0

  if (!hasAnyContent) {
    return (
      <>
        <Header />
        <main>
          <section className="contact-section pt-220 pb-220">
            <div className="container">
              <div className="row justify-content-center">
                <div className="col-lg-8 text-center">
                  <div className="section-title mb-70 wow fadeInDown">
                    <i className="fas fa-tools mb-30 d-block" style={{ color: '#63ab45', fontSize: '3.5rem' }} aria-hidden />
                    <span className="sub-title">{c.maintenance}</span>
                    <h2>{c.maintenanceTitle}</h2>
                    <p className="mt-40">
                      {c.maintenanceBack}
                    </p>
                  </div>
                  <div className="d-flex flex-wrap justify-content-center gap-3">
                    <Link href={to('/contacto')} className="main-btn primary-btn wow fadeInUp" style={{ padding: '16px 45px' }}>
                      {c.contactUs}
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
        <Footer />
      </>
    )
  }

  return (
    <>
      <Header />
      <main>

        {/* Sin slides en Strapi no se muestra el hero (antes había un respaldo de relleno en inglés) */}
        {hasHeroFromStrapi && <HeroSlider slides={heroSlides} />}

        {/* Features Section - Paquetes desde Strapi single type package (layout index-2) */}
        {packages.length > 0 && (
          <section className="features-section pt-160">
            <div className="container">
              <div className="row justify-content-center">
                <div className="col-xl-8">
                  <div className="section-title text-center mb-45 wow fadeInDown">
                    <span className="sub-title">{h.classicSub}</span>
                    <h2>{h.classicTitle}</h2>
                  </div>
                </div>
              </div>
              <div className="row g-2 g-md-3 justify-content-center">
                {packages.map((pkg: AdaptedDestination, index: number) => (
                  <div key={index} className="col-12 col-md-6 col-xl-3 mb-30 mb-md-40">
                    <PackageCard
                      lang={lang}
                      className={`wow ${index % 2 === 0 ? 'fadeInUp' : 'fadeInDown'}`}
                      href={pkg.link ? to(pkg.link) : '#'}
                      tag={cards.tagClassic}
                      title={pkg.title}
                      image={pkg.image && !pkg.image.includes('las-tres-tzimoleras') ? pkg.image : '/assets/images/place/single-place-1.jpg'}
                      badge={pkg.badge}
                      description={pkg.route ? undefined : pkg.description}
                      duration={pkg.duration}
                      route={pkg.route}
                      price={pkg.price}
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Adventure Packages Section - Datos desde Strapi (Adventure con home: true). Misma tarjeta que Paquetes. */}
        {adventures.length > 0 && (
          <section className="features-section pt-160">
            <div className="container">
              <div className="row justify-content-center">
                <div className="col-xl-8 col-lg-10">
                  <div className="section-title text-center mb-45 wow fadeInDown">
                    <span className="sub-title">{h.adventureSub}</span>
                    <h2>{h.adventureTitle}</h2>
                  </div>
                </div>
              </div>
              <div className="row g-2 g-md-3 justify-content-center">
                {adventures.map((adventure: AdaptedSeason, index: number) => (
                  <div key={adventure.link || index} className="col-12 col-md-6 col-xl-3 mb-30 mb-md-40">
                    <PackageCard
                      lang={lang}
                      className={`wow ${index % 2 === 0 ? 'fadeInUp' : 'fadeInDown'}`}
                      href={to(getPackageDetailHref(adventure.link))}
                      tag={cards.tagAdventure}
                      title={adventure.title}
                      image={adventure.image}
                      badge={adventure.badge}
                      description={adventure.category || adventure.description}
                      departureDate={adventure.dateFormatted}
                      duration={adventure.duration}
                      accommodation={adventure.accommodation}
                      minimum={adventure.minimum}
                      price={adventure.price}
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Tours Section */}
        {destinations.length > 0 && (
          <section className="services-seciton tours-home pt-160 pb-160">
            <div className="container">
              <div className="row justify-content-center">
                <div className="col-xl-8 col-lg-10">
                  <div className="section-title text-center mb-60 wow fadeInDown">
                    <span className="sub-title">{h.toursSub}</span>
                    <h2>{h.toursTitle}</h2>
                  </div>
                </div>
              </div>
              <div className="places-section__container wow fadeInUp">
                <ToursHomeSlider>
                  {destinations.map((destination: AdaptedDestination, index: number) => (
                    <div key={index} className="places-section__item">
                      <PackageCard
                        lang={lang}
                        href={to(getTourDetailHref(destination))}
                        tag={cards.tagTour}
                        noPriceText={cards.moreInfo}
                        title={destination.title}
                        image={destination.image}
                        badge={destination.badge}
                        description={tourCardSubtitle(destination)}
                        departureDate={destination.departureDate}
                        duration={destination.duration}
                        price={destination.price}
                      />
                    </div>
                  ))}
                </ToursHomeSlider>
              </div>
            </div>
          </section>
        )}

        {/* Activity Section */}
        <section className="activity-section">
          <div className="activity-wrapper-bgc text-white black-bg">
            <div className="container">
              <div className="row justify-content-center">
                <div className="col-xl-7">
                  <div className="section-title text-center mb-50 wow fadeInDown">
                    <span className="sub-title">{h.servicesSub}</span>
                    <h2>{h.servicesTitle}</h2>
                  </div>
                </div>
              </div>
              <div className="row">
                <div className="col-lg-4">
                  <div className="activity-nav-tab mb-50 wow fadeInLeft">
                    <ul className="nav nav-tabs">
                      {services.length > 0 ? (
                        services.map((svc, idx) => (
                          <li key={svc.title || idx} className="nav-item" role="presentation">
                            <a
                              href={`#tab${idx + 1}`}
                              className={`nav-link ${idx === 0 ? 'active' : ''}`}
                              data-bs-toggle="tab"
                              data-bs-target={`#tab${idx + 1}`}
                            >
                              {svc.subtitle || svc.title || `Servicio ${idx + 1}`}
                            </a>
                          </li>
                        ))
                      ) : (
                        <li className="nav-item" role="presentation">
                          <a href="#tab1" className="nav-link active" data-bs-toggle="tab" data-bs-target="#tab1">
                            Nuestros Servicios
                          </a>
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
                <div className="col-lg-8">
                  <div className="tab-content mb-50 wow fadeInRight">
                    {services.length > 0 ? (
                      services.map((svc, idx) => (
                        <div
                          key={svc.title || idx}
                          className={`tab-pane fade ${idx === 0 ? 'show active' : ''}`}
                          id={`tab${idx + 1}`}
                        >
                          <div className="row pt-50">
                            <div className="col-md-6">
                              <div className="activity-content-box pl-lg-40">
                                <h3 className="title">{svc.title || svc.subtitle || h.serviceFallback}</h3>
                                {svc.description && (
                                  <p>{svc.description}</p>
                                )}
                                {svc.listItems.length > 0 && (
                                  <ul className="check-list">
                                    {svc.listItems.map((item, i) => (
                                      <li key={i}>
                                        <i className="fas fa-badge-check"></i>
                                        {item}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                            <div className="col-md-6">
                              <div className="activity-image-box">
                                <img
                                  src={cloudinaryWidth(svc.imageUrl, 1000)}
                                  className="radius-12"
                                  loading="lazy"
                                  decoding="async"
                                  alt={svc.title || h.serviceImageAlt}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="tab-pane fade show active" id="tab1">
                        <div className="row align-items-center">
                          <div className="col-md-6">
                            <div className="activity-content-box pl-lg-40">
                              <h3 className="title">{h.servicesTitle}</h3>
                              <ul className="check-list">
                                {h.servicesList.map((item) => (
                                  <li key={item}><i className="fas fa-badge-check"></i>{item}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                          <div className="col-md-6">
                            <div className="activity-image-box">
                              <img src="/assets/images/gallery/activity.webp" className="radius-12" alt={h.servicesImageAlt} loading="lazy" decoding="async" />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Testimonial Section */}
        {testimonial && (
          <section className="testimonial-section pt-200">
            <div className="container">
              <div className="row justify-content-center">
                <div className="col-xl-8">
                  <div className="section-title text-center mb-50 wow fadeInDown">
                    <span className="sub-title">{h.testimonialsSub}</span>
                    <h2>{h.testimonialsTitle}</h2>
                  </div>
                </div>
              </div>
              <div className="row align-items-xl-center">
                <div className="col-xl-5 col-lg-12 order-2 order-xl-1">
                  <div className="testimonial-one_image-box mb-40 wow fadeInLeft">
                    <img
                      src={testimonial.photoUrl ? cloudinaryWidth(testimonial.photoUrl, 1200) : '/assets/images/testimonial/testimonial-1.jpg'}
                      loading="lazy"
                      decoding="async"
                      alt={testimonial.name ? h.testimonialAlt(testimonial.name) : 'Testimonial'}
                      width={875}
                      height={565}
                      style={{ width: '875px', height: '565px', objectFit: 'cover' }}
                    />
                  </div>
                </div>
                <div className="col-xl-7 col-lg-12 order-1 order-xl-2">
                  <div className="testimonial-slider-one pl-lg-55 mb-40 wow fadeInRight">
                    <div className="gw-testimonial-item">
                      <div className="testimonial-inner-content">
                        <div className="quote-rating-box px-4">
                          <div className="icon">
                            <img src="/assets/images/testimonial/quote.png" alt="" width={88} height={68} loading="lazy" />
                          </div>
                          <div className="ratings-box">
                            <h3 className="h4">{h.serviceQuality}</h3>
                            <ul className="ratings">
                              <li><i className="fas fa-star"></i></li>
                              <li><i className="fas fa-star"></i></li>
                              <li><i className="fas fa-star"></i></li>
                              <li><i className="fas fa-star"></i></li>
                              <li><i className="fas fa-star"></i></li>
                            </ul>
                          </div>
                        </div>
                        <p className="px-4">
                          {testimonial.testimonial || 'To take a trivial example which of usev undertakes laborious physical exercise excepto obtain advantage from has any right to find fault with man who chooses to enjoy'}
                        </p>
                        <div className="author-thumb-title px-4">
                          <div className="author-thumb">
                            <img
                              src={testimonial.profilePhotoUrl ? cloudinaryWidth(testimonial.profilePhotoUrl, 160) : '/assets/images/testimonial/author-1.jpg'}
                              loading="lazy"
                              decoding="async"
                              alt={testimonial.name || 'Author Image'}
                              width={80}
                              height={80}
                              style={{ width: '80px', height: '80px', objectFit: 'cover' }}
                            />
                          </div>
                          <div className="author-title">
                            <h3 className="title">{testimonial.name || 'Douglas D. Hall'}</h3>
                            <p className="position">{testimonial.ocupation || 'CEO & Founder'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Seasonal Packages Section - Datos desde Strapi (Holiday), fallback como Testimonial */}
        {seasons.length > 0 && (
          <section className="seasonal-packages-section pt-200">
            <div className="container">
              <div className="row justify-content-center">
                <div className="col-xl-6">
                  <div className="section-title text-center mb-45 wow fadeInDown">
                    <span className="sub-title">{h.seasonSub}</span>
                    <h2>{h.seasonTitle}</h2>
                  </div>
                </div>
              </div>
              <div className="row g-2 g-md-3 justify-content-center">
                {seasons.map((season: AdaptedSeason, index: number) => (
                  <div key={season.link || index} className="col-12 col-md-6 col-xl-3 mb-30 mb-md-40">
                    <PackageCard
                      lang={lang}
                      className={`wow ${index % 2 === 0 ? 'fadeInUp' : 'fadeInDown'}`}
                      href={to(getPackageDetailHref(season.link))}
                      tag={cards.tagSeason}
                      title={season.title}
                      image={season.image}
                      badge={season.badge}
                      description={season.category || season.description}
                      departureDate={season.dateFormatted}
                      duration={season.duration}
                      price={season.price}
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Gallery Section - slider inicializado en cliente (igual que hero en Vercel) */}
        <GallerySlider images={galleryImages.length > 0 ? galleryImages : GALLERY_FALLBACK_IMAGES} />

      </main>
      <Footer />
    </>
  )
}

