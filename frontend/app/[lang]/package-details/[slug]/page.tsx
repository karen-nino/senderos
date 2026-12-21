import type { Metadata } from 'next'
import { localizePath, pageAlternates, type Lang } from '@/lib/i18n'
import { getDictionary } from '@/lib/dictionaries'
import React from 'react'
import Header from '@/components/Header'
import Footer from '@/components/Footer'
import Link from 'next/link'
import { notFound } from 'next/navigation'
// import PlaceSlider from '@/components/PlaceSlider'
import GallerySlider from '@/components/GallerySlider'
import RichNote from '@/components/RichNote'
import PackageQuote, { type PackageKind } from '@/components/PackageQuote'
import { JsonLd, buildProductJsonLd } from '@/components/JsonLd'
import { detailSlugs, fetchPackageBySlug, fetchHolidayBySlug, fetchAdventureBySlug, fetchPackages, fetchSeasonsForPackagesPage, fetchAdventuresForPackagesPage, getPackageDetailHref } from '@/lib/strapi'
import { cloudinaryWidth } from '@/lib/cloudinary'

const SITE_URL = 'https://senderosdechiapas.com.mx'

/** Extrae la URL del src de un iframe o devuelve la URL apropiada para el mapa */
function getMapUrl(
  map: string | undefined | Record<string, unknown>,
  location: string,
): string {
  const mapStr =
    typeof map === 'string'
      ? map
      : map && typeof map === 'object' && typeof (map as { map?: string }).map === 'string'
        ? (map as { map: string }).map
        : undefined;
  if (!mapStr) {
    return `https://maps.google.com/maps?q=${encodeURIComponent(location)}&t=&z=13&ie=UTF8&iwloc=&output=embed`;
  }
  const srcMatch = mapStr.match(/src=["']([^"']+)["']/);
  if (srcMatch) return srcMatch[1];
  if (mapStr.startsWith('http')) return mapStr;
  return `https://maps.google.com/maps?q=${encodeURIComponent(mapStr)}&t=&z=13&ie=UTF8&iwloc=&output=embed`;
}

const FALLBACK = {
  title: 'Ruta',
  description: '',
  idealFor: undefined as string | undefined,
  image: '/assets/images/place/single-place-1.jpg',
  imagesDetails: [] as string[],
  price: '$$$',
  priceInternational: undefined as string | undefined,
  duration: 'Consultar',
  route: undefined as string | undefined,
  routeList: undefined as string[] | undefined,
  includes: undefined as string[] | undefined,
  noIncludes: undefined as string[] | undefined,
  recommendation: undefined as string[] | undefined,
  itinerary: undefined as Array<{ dayTitle: string; time?: string; activity: string; routeItinerary?: string; accommodation?: string }> | undefined,
  calendarStart: undefined as string | undefined,
  calendarEnd: undefined as string | undefined,
  mapItem: undefined as Array<{ map?: string; title?: string }> | undefined,
  pricePerPerson: undefined as Array<{ occupation: string; price: string }> | undefined,
  accommodation: undefined as string | undefined,
  departure: undefined as string | undefined,
  transport: undefined as string | undefined,
  minimum: undefined as string | undefined,
  departureDate: undefined as string | undefined,
}

interface PageProps {
  params: Promise<{ slug: string; lang: Lang }>;
}

// 24 h, igual que STRAPI_REVALIDATE_SECONDS (Next pide un literal aquí)
export const revalidate = 86400

/** Genera de antemano los detalles en español; los demás (inglés, ocultos o nuevos) se guardan en su primera visita. */
export async function generateStaticParams({ params }: { params: { lang: Lang } }) {
  if (params.lang !== 'es') return []
  const [packages, seasons, adventures] = await Promise.all([
    fetchPackages('es'),
    fetchSeasonsForPackagesPage('es'),
    fetchAdventuresForPackagesPage('es'),
  ])
  const visible = packages.filter((p) => (p.badge || '') !== 'oculto')
  return detailSlugs([...visible, ...seasons, ...adventures].map((p) => getPackageDetailHref(p.link)))
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, lang } = await params
  const [packageData, holidayData, adventureData] = await Promise.all([
    fetchPackageBySlug(slug, lang),
    fetchHolidayBySlug(slug, lang),
    fetchAdventureBySlug(slug, lang),
  ])
  const pkg = packageData ?? holidayData ?? adventureData
  if (!pkg) notFound()
  const dt = getDictionary(lang).detail
  const title = pkg?.title ?? dt.packageFallback
  const description =
    pkg?.description?.replace(/\s+/g, ' ').trim().slice(0, 160) ||
    dt.metaPackage(title, pkg?.price ?? dt.toConfirm)
  const alternates = pageAlternates(lang, `/paquete-detalles/${slug}`)
  const canonical = alternates.canonical
  const image = pkg?.imagesDetails?.[0] ?? pkg?.image
  const ogImage = image ? (image.startsWith('http') ? image : `${SITE_URL}${image.startsWith('/') ? image : `/${image}`}`) : undefined
  return {
    title: `${title} - Senderos de Chiapas`,
    description,
    alternates,
    openGraph: {
      title: `${title} - Senderos de Chiapas`,
      description,
      url: canonical,
      ...(ogImage && { images: [{ url: ogImage, width: 1200, height: 630, alt: title }] }),
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} - Senderos de Chiapas`,
      description,
      ...(ogImage && { images: [ogImage] }),
    },
  }
}

export default async function PaqueteDetailPage({ params }: PageProps) {
  const { slug, lang } = await params
  const to = (path: string) => localizePath(lang, path)
  const dt = getDictionary(lang).detail
  const tt = getDictionary(lang).tour
  const [packageData, holidayData, adventureData, allPackages] = await Promise.all([
    fetchPackageBySlug(slug, lang),
    fetchHolidayBySlug(slug, lang),
    fetchAdventureBySlug(slug, lang),
    fetchPackages(lang),
  ])
  // Mostrar paquete normal, de temporada (Holiday) o de aventura (Adventure) según el slug
  const pkg = packageData ?? holidayData ?? adventureData
  // Strapi respondió y el paquete no existe: 404 (si Strapi falla, la consulta lanza el error)
  if (!pkg) notFound()
  // Tipo según de dónde salió el paquete (mismo orden que arriba): clásico, temporada o aventura
  const kind: PackageKind = packageData ? 'classic' : holidayData ? 'season' : adventureData ? 'adventure' : 'classic'
  const locationLabel = pkg.route ?? pkg.title ?? 'Chiapas, México'

  // Hasta 3 paquetes aleatorios (distintos al actual) para "Más paquetes"
  const otherPackages = allPackages.filter((p) => p.slug && p.slug !== slug)
  const shuffled = [...otherPackages].sort(() => Math.random() - 0.5)
  const otherPackagesList = shuffled.slice(0, 3)
  // Cada viñeta de route en Strapi = una línea; si no hay routeList, fallback por comas o un solo ítem
  const fallbackRouteItems = (pkg.route ?? locationLabel).split(',').map((s) => s.trim()).filter(Boolean)
  const displayRouteItems =
    pkg.routeList && pkg.routeList.length > 0
      ? pkg.routeList
      : fallbackRouteItems.length > 0
        ? fallbackRouteItems
        : [locationLabel]

  // Imágenes únicas para la sección Galería
  const galleryImages = (() => {
    const raw = (pkg.imagesDetails?.filter(Boolean) ?? []) as string[]
    const base = (pkg.image ? [pkg.image] : []) as string[]
    const list = raw.length > 0 ? raw : base.length > 0 ? base : [FALLBACK.image]
    const seen = new Set<string>()
    return list.filter((u) => (seen.has(u) ? false : (seen.add(u), true)))
  })()


  const packageJsonLd = buildProductJsonLd({
    name: pkg.title,
    description: (pkg.description ?? '').toString().replace(/\s+/g, ' ').trim() || dt.ldPackage(pkg.title, pkg.price),
    image: pkg.imagesDetails?.length ? pkg.imagesDetails : [pkg.image],
    url: `${SITE_URL}${to(`/paquete-detalles/${slug}`)}`,
    price: pkg.price,
    duration: pkg.duration,
    durationLabel: tt.duration,
    providerName: 'Senderos de Chiapas',
  })

  return (
    <>
      <JsonLd data={packageJsonLd} />
      <Header />
      <main>

        {/* ====== Start Place Details Section (basado en destination-details) ====== */}
        <section className="place-details-section">
          {/* Place Slider - mosaico horizontal (oculto por el momento) */}
          {/* {(() => {
            const gallery = (() => {
              const raw = (pkg.imagesDetails?.filter(Boolean) ?? []) as string[]
              const base = (pkg.image ? [pkg.image] : []) as string[]
              const list = raw.length > 0 ? raw : base.length > 0 ? base : [FALLBACK.image]
              const seen = new Set<string>()
              return list.filter((u) => (seen.has(u) ? false : (seen.add(u), true)))
            })()
            const images = (() => {
              const list = gallery.length > 0 ? gallery : [FALLBACK.image]
              return [0, 1, 2, 3].map((i) => list[i % list.length])
            })()

            return <PlaceSlider images={images} alt={pkg.title} />
          })()} */}

          <div className="container">
            <div className="tour-details-wrapper pt-80">
              {/* Tour Title Wrapper */}
              <div className="tour-title-wrapper pb-30 wow fadeInUp">
                <div className="row">
                  <div className="col-12">
                    <div className="tour-title mb-20">
                      <span className="tour-label">{dt.packageLabel}</span>
                      <h1 className="title">{pkg.title}</h1>
                    </div>
                  </div>
                </div>
              </div>

              {/* Galería - Visible only on mobile/tablet, antes de los Detalles del paquete */}
              {galleryImages.length > 0 && (
                <div className="d-block d-xl-none">
                  <div className="package-description wow fadeInUp mb-40">
                    <GallerySlider images={galleryImages} embed />
                  </div>
                </div>
              )}

              {/* Aviso "ideal para" - Visible only on mobile/tablet, antes de Detalles del paquete */}
              {pkg.idealFor && (
                <div className="package-ideal-for d-block d-xl-none mb-40" role="note">
                  <div className="package-ideal-for__box">
                    <i className="fas fa-exclamation-triangle" aria-hidden></i>
                    <div className="package-ideal-for__text"><RichNote text={pkg.idealFor} /></div>
                  </div>
                </div>
              )}

              {/* Booking Info + Calendar - Visible only on mobile/tablet */}
              <div className="sidebar-widget-area d-block d-xl-none pb-30">
                <div className="sidebar-widget booking-info-widget wow fadeInUp mb-40">
                  <h4 className="widget-title">{dt.packageDetails}</h4>
                  <ul className="info-list info-list--stack">
                    <li><span><i className="fal fa-clock"></i>{tt.duration}<span>{pkg.duration || tt.variable}</span></span></li>
                    {pkg.accommodation && <li><span><i className="far fa-bed"></i>{tt.accommodation}<span>{pkg.accommodation}</span></span></li>}
                    {pkg.departure && <li><span><i className="far fa-map-marker-alt"></i>{dt.departure}<span>{pkg.departure}</span></span></li>}
                    {pkg.transport && <li><span><i className="fal fa-bus"></i>{tt.transport}<span>{pkg.transport}</span></span></li>}
                    {pkg.minimum && <li><span><i className="fal fa-users"></i>{tt.minParticipants}<span>{pkg.minimum}</span></span></li>}
                    <PackageQuote
                      price={pkg.price}
                      priceInternational={pkg.priceInternational}
                      pricePerPerson={pkg.pricePerPerson}
                      // Temporada: la fecha de salida es la del paquete, el modal no la pregunta
                      fixedDate={kind === 'season' ? { text: pkg.departureDate, start: pkg.calendarStart, end: pkg.calendarEnd } : undefined}
                      title={pkg.title}
                      kind={kind}
                    />
                  </ul>
                </div>
                {(pkg.calendarStart || pkg.calendarEnd) && (
                  <div className="calendar-wrapper wow fadeInUp mb-40">
                    <div
                      className="calendar-container"
                      data-calendar-date={pkg.calendarStart ?? ''}
                      data-calendar-end={pkg.calendarEnd ?? ''}
                    />
                  </div>
                )}
              </div>

              <div className="row">
                <div className="col-xl-8">
                  {/* Galería - sólo desktop (en mobile se muestra arriba, antes de los Detalles) */}
                  {galleryImages.length > 0 && (
                    <div className="d-none d-xl-block">
                      <div className="package-description pt-45 wow fadeInUp mb-40">
                        <GallerySlider images={galleryImages} embed />
                      </div>
                    </div>
                  )}

                  {/* Aviso destacado: para quién es ideal este paquete (antes de la Descripción) - solo desktop; en mobile se muestra arriba de Detalles del paquete */}
                  {pkg.idealFor && (
                    <div className="package-ideal-for d-none d-xl-block pt-45 wow fadeInUp" role="note">
                      <div className="package-ideal-for__box">
                        <i className="fas fa-exclamation-triangle" aria-hidden></i>
                        <div className="package-ideal-for__text"><RichNote text={pkg.idealFor} /></div>
                      </div>
                    </div>
                  )}

                  {/* Bloque: descripción del paquete y lista de lugares de la ruta */}
                  <div className="package-description-route pt-45 wow fadeInUp mb-20">
                    {pkg.description && (
                      <>
                        <h4 className="title">{dt.description}</h4>
                        <p>{pkg.description}</p>
                      </>
                    )}
                    {pkg.pricePerPerson && pkg.pricePerPerson.length > 0 && (
                      <div className="price-per-person">
                        <h4 className="title">{dt.pricePerGroup}</h4>
                        <table className="price-per-person__table">
                          <thead>
                            <tr>
                              <th scope="col">{dt.occupancy}</th>
                              <th scope="col">{dt.costPerPerson}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pkg.pricePerPerson.map((row, i) => (
                              <tr key={i}>
                                <td>{row.occupation}</td>
                                <td>{row.price}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <h4 className="title">{dt.route}</h4>
                    <p>{dt.routeIntroPackage}</p>
                    <div className="row align-items-lg-center">
                      <div className="col-lg-12">
                        <ul className="check-list">
                          {displayRouteItems.map((item: string, i: number) => (
                            <li key={i}><i className="fas fa-route"></i>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>

                  {/* Bloque: servicios incluidos en el paquete */}
                  <div className="package-includes pt-45 wow fadeInUp mb-40">
                    <h4>{dt.includes}</h4>
                    <p>{dt.includesIntroPackage}</p>
                    <div className="row align-items-lg-center">
                      <div className="col-lg-12">
                        <ul className="check-list">
                          {pkg.includes && pkg.includes.length > 0
                            ? pkg.includes.map((item: string, i: number) => (
                              <li key={i}><i className="fas fa-badge-check"></i>{item}</li>
                            ))
                            : (
                              <>
                                <li><i className="fas fa-badge-check"></i>{dt.includes}</li>
                              </>
                            )}
                        </ul>
                      </div>
                    </div>
                  </div>

                  {/* Bloque: servicios NO incluidos — solo si el paquete tiene datos en noIncludes */}
                  {pkg.noIncludes && pkg.noIncludes.length > 0 && (
                    <div className="package-includes package-includes--excluded pt-45 wow fadeInUp mb-40">
                      <h4>{dt.notIncludes}</h4>
                      <p>{dt.notIncludesIntro}</p>
                      <div className="row align-items-lg-center">
                        <div className="col-lg-12">
                          <ul className="check-list">
                            {pkg.noIncludes.map((item: string, i: number) => (
                              <li key={i}><i className="fas fa-times"></i>{item}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Bloque: recomendaciones — solo si el paquete tiene datos en recommendation */}
                  {pkg.recommendation && pkg.recommendation.length > 0 && (
                    <div className="package-recommendations pt-45 wow fadeInUp mb-100">
                      <h4 className="title">{dt.recommendations}</h4>
                      <p>{dt.recommendationsIntro}</p>
                      <div className="row align-items-lg-center">
                        <div className="col-lg-12">
                          <ul className="check-list">
                            {pkg.recommendation.map((item: string, i: number) => (
                              <li key={i}><i className="fas fa-lightbulb"></i>{item}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Days Area - Itinerario (solo se muestra si hay datos) */}
                  {pkg.itinerary && pkg.itinerary.length > 0 && (
                    <div className="days-area mb-100 wow fadeInUp">
                      <h4 className="title">{dt.itinerary}</h4>
                      <p className="pb-4">{dt.itineraryIntroPackage}</p>
                      {(() => {
                        const daysMap = new Map<string, typeof pkg.itinerary>();
                        for (const item of pkg.itinerary!) {
                          const day = item.dayTitle || 'Día';
                          if (!daysMap.has(day)) daysMap.set(day, []);
                          daysMap.get(day)!.push(item);
                        }
                        const days = Array.from(daysMap.keys());
                        const dayIds = days.map((d, i) => `day${i + 1}`);
                        return (
                          <>
                            <ul className="nav nav-tabs mb-35">
                              {days.map((day, i) => (
                                <li key={day} className="nav-item">
                                  <button
                                    className={`nav-link ${i === 0 ? 'active' : ''}`}
                                    data-bs-toggle="tab"
                                    data-bs-target={`#${dayIds[i]}`}
                                    type="button"
                                  >
                                    {day}
                                  </button>
                                </li>
                              ))}
                            </ul>
                            <div className="tab-content">
                              {days.map((day, i) => (
                                <div
                                  key={day}
                                  className={`tab-pane fade ${i === 0 ? 'show active' : ''}`}
                                  id={dayIds[i]}
                                >
                                  <div className="content-box">
                                    <ul className="check-list">
                                      {daysMap.get(day)!.map((item: { dayTitle: string; time?: string; activity: string; description?: string; routeItinerary?: string; accommodation?: string }, j: number) => (
                                        <React.Fragment key={j}>
                                          <li>
                                            <i className="fas fa-map-marker-alt"></i>
                                            {item.time ? `${item.time} - ` : ''}
                                            {item.activity}
                                          </li>
                                          {item.accommodation && (
                                            <li><i className="fas fa-bed"></i> {item.accommodation}</li>
                                          )}
                                          {item.routeItinerary && (
                                            <li><i className="fas fa-route"></i> {item.routeItinerary}</li>
                                          )}
                                          {item.description && (
                                            <li className="text-muted pb-40" style={{ listStyle: 'none' }}>
                                              {item.description}
                                            </li>
                                          )}
                                        </React.Fragment>
                                      ))}
                                    </ul>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}

                  {/* Map Box(es) - solo se muestra si hay mapItem en Strapi */}
                  {pkg.mapItem?.length
                    ? pkg.mapItem
                      .map((item) => ({
                        src: getMapUrl(item.map, locationLabel),
                        title: item.title?.trim() || dt.location,
                      }))
                      .filter((e) => e.src)
                      .map((entry, i) => (
                        <div
                          key={i}
                          className="map-box mb-100 wow fadeInUp"
                        >
                          <h4 className="title pb-4">{entry.title}</h4>
                          <iframe
                            src={entry.src}
                            title={dt.map(entry.title)}
                          />
                        </div>
                      ))
                    : null}
                </div>

                {/* Sidebar */}
                <div className="col-xl-4">
                  <div className="sidebar-widget-area pt-60 pl-lg-30">
                    {/* Booking Info Widget - Visible only on desktop (xl) */}
                    <div className="d-none d-xl-block">
                      <div className="sidebar-widget booking-info-widget wow fadeInUp mb-100">
                        <h4 className="widget-title">{dt.packageDetails}</h4>
                        <ul className="info-list info-list--stack">
                          <li><span><i className="fal fa-clock"></i>{tt.duration}<span>{pkg.duration || tt.variable}</span></span></li>
                          {pkg.accommodation && <li><span><i className="far fa-bed"></i>{tt.accommodation}<span>{pkg.accommodation}</span></span></li>}
                          {pkg.departure && <li><span><i className="far fa-map-marker-alt"></i>{dt.departure}<span>{pkg.departure}</span></span></li>}
                          {pkg.transport && <li><span><i className="fal fa-bus"></i>{tt.transport}<span>{pkg.transport}</span></span></li>}
                          {pkg.minimum && <li><span><i className="fal fa-users"></i>{tt.minParticipants}<span>{pkg.minimum}</span></span></li>}
                          <PackageQuote
                            price={pkg.price}
                            priceInternational={pkg.priceInternational}
                            pricePerPerson={pkg.pricePerPerson}
                            // Temporada: la fecha de salida es la del paquete, el modal no la pregunta
                            fixedDate={kind === 'season' ? { text: pkg.departureDate, start: pkg.calendarStart, end: pkg.calendarEnd } : undefined}
                            title={pkg.title}
                            kind={kind}
                          />
                        </ul>
                      </div>
                      {(pkg.calendarStart || pkg.calendarEnd) && (
                        <div className="calendar-wrapper wow fadeInUp mb-100">
                          <div
                            className="calendar-container"
                            data-calendar-date={pkg.calendarStart ?? ''}
                            data-calendar-end={pkg.calendarEnd ?? ''}
                          />
                        </div>
                      )}
                    </div>
                    {/* Recent Place Widget - hasta 3 paquetes aleatorios */}
                    <div className="sidebar-widget recent-place-widget mb-160 wow fadeInUp">
                      <h4 className="widget-title">{dt.morePackages}</h4>
                      <ul className="recent-place-list">
                        {otherPackagesList.length > 0 &&
                          otherPackagesList.map((p, i) => (
                            <li key={p.slug ?? `${p.title}-${i}`} className="place-thumbnail-content">
                              <img src={p.image && !p.image.includes('las-tres-tzimoleras') ? cloudinaryWidth(p.image, 800) : FALLBACK.image} alt={p.title} loading="lazy" decoding="async" />
                              <div className="place-content">
                                <h5>
                                  <Link href={to(p.slug ? `/paquete-detalles/${p.slug}` : (p.link || '/paquetes'))} className="recent-place-title-link">{p.title}</Link>
                                </h5>
                                {(p.duration || p.price) && (
                                  <ul className="place-meta recent-place-meta list-unstyled mt-1 mb-0 small">
                                    {p.duration && <li><i className="fal fa-clock me-1"></i>{p.duration}</li>}
                                    {p.price && <li><i className="fal fa-box-usd me-1"></i>{p.price}</li>}
                                  </ul>
                                )}
                              </div>
                            </li>
                          ))
                        }
                      </ul>
                      <div className="place-content">
                        <h5><Link href={to('/paquetes')} className="recent-place-title-link">{dt.allPackages}</Link></h5>
                      </div>
                    </div>
                  </div>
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
