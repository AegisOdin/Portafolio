// Single source for the professional profile, in Spanish and English.
// Used by the page, the i18n dictionary, /index.md, /llms.txt and the CV PDF
// (scripts/gen-cv-pdf.ts). Keep it free of DOM and Astro imports.

export type Text = { es: string; en: string };

export interface BulletGroup {
  title?: Text;
  bullets: Text[];
}

export interface Job {
  id: string;
  org: string;
  host: string;
  url: string;
  state: "ACTIVE" | "COMPLETED";
  title: Text;
  period: Text;
  mode: Text;
  intro?: Text;
  /** Short version shown first on the page and in the PDF; groups hold the full detail. */
  highlights?: Text[];
  groups: BulletGroup[];
  tech: string[];
}

export interface Project {
  slug: string;
  name: Text;
  org: Text;
  role: Text;
  period: Text;
  summary: Text;
  stack: string[];
  url?: string;
  /** Full card on the page and entry in the PDF; the rest go in a compact list. */
  featured?: boolean;
  status: "PROD" | "INTERNAL" | "COMPLETED" | "OPEN SOURCE" | "PRIVATE";
}

export const contact = {
  name: "Neftali Odín García Ramírez",
  email: "odingarra@gmail.com",
  phone: "+52 443 214 3605",
  phoneHref: "tel:+524432143605",
  site: "https://odingarra.dev",
  github: "https://github.com/AegisOdin",
  linkedin: "https://www.linkedin.com/in/neftali-odin-garcia-ramirez-605536327/",
  location: "Morelia, Michoacán, México",
  cv: "/CV_Neftali_Odin_Garcia.pdf",
};

export const summary: Text = {
  es: "Desarrollador Full Stack y Odoo, y estudiante del último año de Ingeniería en Sistemas Computacionales. Construyo aplicaciones de negocio de extremo a extremo con Python, SQL y TypeScript: facturación electrónica, ventas, CRM e inventario, desde los requerimientos del cliente hasta la revisión de código y el CI/CD. Experiencia práctica con ingesta de datos por API, validación de datos financieros, asistentes de IA con uso de herramientas y pruebas automatizadas.",
  en: "Full stack and Odoo developer, and final-year Computer Systems Engineering student. I build business applications end to end with Python, SQL and TypeScript: e-invoicing, sales, CRM and inventory, from client requirements through code review and CI/CD. Hands-on with API data ingestion, financial data validation, AI assistants with tool use, and automated testing.",
};

export const education = {
  degree: {
    es: "Ingeniería en Sistemas Computacionales",
    en: "B.S. in Computer Systems Engineering",
  },
  school: "Instituto Tecnológico de Morelia",
  period: { es: "2022 – 2027 (previsto)", en: "2022 – 2027 (expected)" },
};

export const languages: Text = {
  es: "Español nativo · Inglés profesional",
  en: "Spanish (native) · English (professional working proficiency)",
};

export const certification = "Certificate of completion: Introduction to subagents";

export const experience: Job[] = [
  {
    id: "tekniu",
    org: "Tekniu México",
    host: "tekniu.mx",
    url: "https://wiki.tekniu.org/login?from=%2F",
    state: "ACTIVE",
    title: { es: "Desarrollador Full Stack", en: "Full Stack Developer" },
    period: { es: "mar 2026 — actualidad", en: "Mar 2026 — present" },
    mode: { es: "Híbrido · Equipo ágil", en: "Hybrid · Agile team" },
    intro: {
      es: "Consultora especializada en soluciones Odoo ERP para PyMEs mexicanas e internacionales.",
      en: "Consultancy specializing in Odoo ERP solutions for Mexican and international SMEs.",
    },
    highlights: [
      {
        es: "Construí un asistente de ventas por WhatsApp sobre la API de Claude que responde con catálogo, existencias y precios reales, y pasa la conversación a un vendedor cuando hace falta.",
        en: "Built a WhatsApp sales assistant on the Claude API that answers with live catalog, stock and price data, and hands off to a salesperson when needed.",
      },
      {
        es: "Rastreé la lentitud del asistente (20–60 s en staging) hasta la programación de la cola de trabajos, no el modelo, y rediseñé el disparador para eliminar esa espera.",
        en: "Traced slow assistant replies (20–60 s in staging) to job-queue scheduling rather than the model, and redesigned the trigger to remove the queue wait.",
      },
      {
        es: "Diseñé la deduplicación de prospectos entre WhatsApp, formulario web y chatbot para un CRM de unos 49,000 contactos.",
        en: "Designed lead deduplication across WhatsApp, web form and chatbot channels for a CRM with about 49,000 contacts.",
      },
      {
        es: "Desarrollé complementos de pago y cálculos de impuestos para una plataforma de facturación CFDI 4.0, con aritmética decimal exacta y pruebas automatizadas.",
        en: "Developed payment-receipt and tax calculations for a CFDI 4.0 e-invoicing platform, with exact decimal arithmetic and automated tests.",
      },
      {
        es: "Desarrollé en Odoo pedidos B2B y dropshipping para mayoristas, con disponibilidad por almacén y hojas de ruta con control de capacidad.",
        en: "Developed B2B ordering and dropshipping for wholesalers in Odoo, with per-warehouse availability and route sheets with capacity checks.",
      },
      {
        es: "Más de 95 pull requests integrados y más de 20 revisados a compañeros; trato directo con clientes para definir requerimientos y estimaciones.",
        en: "Merged 95+ pull requests and reviewed 20+ from teammates; work directly with clients on requirements and estimates.",
      },
    ],
    groups: [
      {
        title: {
          es: "IA y CRM · distribuidor de refacciones para motocicleta",
          en: "AI and CRM · motorcycle parts distributor",
        },
        bullets: [
          {
            es: "Construí un asistente de ventas por WhatsApp sobre la API de Claude que usa herramientas para responder con catálogo, existencias y precios reales, y pasa la conversación a un vendedor cuando hace falta.",
            en: "Built a WhatsApp sales assistant on the Claude API that uses tool calls to answer with live catalog, stock and price data, and hands off to a salesperson when needed.",
          },
          {
            es: "Agregué cotizaciones en borrador que el asistente prepara y un vendedor revisa.",
            en: "Added draft quotes prepared by the assistant for a salesperson to review.",
          },
          {
            es: "Habilité al asistente para interpretar fotos del cliente y ayudar a identificar piezas.",
            en: "Enabled the assistant to interpret customer photos to help identify parts.",
          },
          {
            es: "Desarrollé lectura con IA de documentos de identidad, fiscales, de empresa y de domicilio, con validación de formato de RFC, coincidencia de nombres y vigencia.",
            en: "Built AI document reading for identity, tax, company and address documents, with validation of tax ID formats, name matches and expiry dates.",
          },
          {
            es: "Implementé calificación de prospectos de 0 a 100, resúmenes de conversación y alertas de prospectos calientes para ayudar a los vendedores a priorizar.",
            en: "Implemented 0–100 lead scoring, conversation summaries and hot-lead alerts to help salespeople prioritize.",
          },
          {
            es: "Rastreé la lentitud del asistente (20–60 s en staging) hasta la programación de la cola de trabajos, no el modelo, y rediseñé el disparador para eliminar esa espera.",
            en: "Traced slow assistant replies (20–60 s in staging) to job-queue scheduling rather than the model, and redesigned the trigger to remove the queue wait.",
          },
          {
            es: "Diseñé la deduplicación de prospectos entre WhatsApp, formulario web y chatbot: normaliza teléfonos y correos y marca los casos ambiguos para revisión, pensada para un CRM de unos 49,000 contactos.",
            en: "Designed lead deduplication across WhatsApp, web form and chatbot channels, normalizing phone numbers and emails and flagging ambiguous matches for review, for a CRM with about 49,000 contacts.",
          },
          {
            es: "Construí una ingesta programada del gasto publicitario de Meta (API y CSV) con validación de moneda y recargas idempotentes por día y campaña.",
            en: "Built a scheduled ingestion job for Meta advertising spend (API and CSV) with currency checks and idempotent reloads by day and campaign.",
          },
          {
            es: "Integré los formularios de prospectos de Meta con un webhook firmado (HMAC-SHA256) y capturé el anuncio de origen de los prospectos de WhatsApp para atribución.",
            en: "Integrated Meta lead forms through a signed webhook (HMAC-SHA256) and captured the source ad of WhatsApp leads for attribution.",
          },
          {
            es: "Implementé una cola de eventos para la API de Conversiones de Meta con datos de clientes protegidos con hash, identificadores fijos y reintentos automáticos.",
            en: "Implemented a conversion-event queue for the Meta Conversions API with hashed customer data, fixed event IDs and automatic retries.",
          },
        ],
      },
      {
        title: {
          es: "Plataforma de facturación electrónica (CFDI 4.0) · FastAPI y React",
          en: "E-invoicing platform (CFDI 4.0) · FastAPI and React",
        },
        bullets: [
          {
            es: "Desarrollé complementos de pago y cálculos de impuestos con aritmética decimal exacta, cubiertos por pruebas automatizadas.",
            en: "Developed payment-receipt and tax calculations with exact decimal arithmetic, covered by automated tests.",
          },
          {
            es: "Derivé en SQL los saldos y el estado de cobranza en vez de guardarlos, para que cancelar un pago restaure el saldo automáticamente.",
            en: "Derived invoice balances and collection status in SQL instead of storing them, so a cancelled payment restores the balance automatically.",
          },
          {
            es: "Construí los módulos del portal de clientes: emisión de facturas, pagos recibidos, productos, impuestos, receptores y series.",
            en: "Built customer portal modules for invoice issuing, received payments, products, taxes, recipients and invoice series.",
          },
          {
            es: "Agregué soporte multiempresa para que un usuario trabaje con varios RFC.",
            en: "Added multi-company support so one user can work with several tax IDs.",
          },
          {
            es: "Construí una página pública de autofacturación con enlaces temporales donde el cliente final captura sus datos fiscales.",
            en: "Built a public self-invoicing page with temporary links where end customers enter their own tax data.",
          },
          {
            es: "Implementé la lectura del PDF de la constancia fiscal para precargar los datos del contribuyente y corregí errores detectados con documentos reales.",
            en: "Implemented tax-certificate PDF parsing to prefill taxpayer data, and corrected errors found with real documents.",
          },
          {
            es: "Agregué correo transaccional con cola outbox, envío SMTP y plantillas.",
            en: "Added transactional email using an outbox queue, SMTP delivery and templates.",
          },
          {
            es: "Construí recorridos guiados, diseños adaptables y un asistente de registro.",
            en: "Built guided product tours, responsive layouts and a sign-up assistant.",
          },
          {
            es: "Documenté la operación e hice una revisión estática de seguridad de los flujos públicos de registro, recuperación y autofacturación.",
            en: "Documented operations and performed a static security review of the public sign-up, recovery and self-invoicing flows.",
          },
        ],
      },
      {
        title: {
          es: "Ventas B2B y dropshipping · mismo distribuidor",
          en: "B2B sales and dropshipping · same distributor",
        },
        bullets: [
          {
            es: "Desarrollé pedidos B2B con montos mínimos, múltiplos de venta, tipos de entrega, disponibilidad por almacén y productos sustitutos.",
            en: "Developed B2B ordering with minimum order amounts, sales multiples, delivery types, per-warehouse availability and substitute products.",
          },
          {
            es: "Construí para mayoristas el envío directo a su cliente: checkout, remisiones sin marca, etiquetas de paquete y avisos por correo en cada paso.",
            en: "Built a ship-to-my-customer checkout, unbranded delivery notes, package labels and step-by-step email notices for wholesalers.",
          },
          {
            es: "Creé hojas de ruta diarias por vehículo con control de capacidad y bloqueo de salidas con pedidos sin surtir.",
            en: "Created daily route sheets per vehicle with capacity checks, and blocked departures that include unpicked orders.",
          },
          {
            es: "Probé la primera versión contra casos definidos y corregí las fallas encontradas en pagos, límite de crédito y descuentos.",
            en: "Tested the first release against defined cases, then fixed the payment, credit-limit and discount failures found.",
          },
        ],
      },
      {
        title: {
          es: "Wiki interna de documentación · Next.js y NestJS",
          en: "Internal documentation wiki · Next.js and NestJS",
        },
        bullets: [
          {
            es: "Codesarrollé una wiki multiempresa y ayudé a migrarla de archivos JSON estáticos a PostgreSQL, con autenticación JWT y control de acceso por empresa y rol.",
            en: "Co-developed a multi-company wiki, helping migrate it from static JSON files to PostgreSQL with JWT authentication and access control by company and role.",
          },
          {
            es: "Construí edición de texto enriquecido con tablas e imágenes, orden de páginas con arrastrar y soltar, y páginas anidadas.",
            en: "Built rich text editing with tables and images, drag-and-drop page ordering and nested pages.",
          },
          {
            es: "Migré los usuarios a un modelo de muchas empresas por usuario y agregué protecciones contra borrados.",
            en: "Migrated users to a many-to-many company model and added deletion safeguards.",
          },
        ],
      },
      {
        title: { es: "Otros clientes de Odoo", en: "Other Odoo clients" },
        bullets: [
          {
            es: "Entregué a una cadena de ópticas un portal de autofacturación, del pedido de venta a la factura timbrada, con emisores por sucursal y datos fiscales congelados al momento de emitir.",
            en: "Delivered a self-service invoicing portal flow for an optical retailer, from sales order to stamped tax invoice, with per-branch issuers and point-in-time tax data.",
          },
          {
            es: "Corregí errores en reportes de ventas causados por zonas horarias fijas en el código.",
            en: "Fixed sales-report errors caused by hard-coded time zone offsets.",
          },
          {
            es: "Construí para una agencia de publicidad los módulos de catálogo de espacios, propuestas y renovaciones, con aceptación en portal y antigüedad de saldos.",
            en: "Built advertising-space catalog, proposal and renewal modules for an advertising agency, including portal acceptance and receivables aging.",
          },
          {
            es: "Desarrollé escaneo de códigos de barras con control de lotes para dispositivos de almacén.",
            en: "Developed barcode scanning with lot control for warehouse handheld devices.",
          },
          {
            es: "Agregué aprobación de gerente para listas de precios restringidas y bloqueé en punto de venta la venta de productos sin existencias.",
            en: "Added manager approval for restricted price lists and blocked point-of-sale sales of out-of-stock products.",
          },
        ],
      },
      {
        title: { es: "Forma de trabajo", en: "Ways of working" },
        bullets: [
          {
            es: "Más de 95 pull requests integrados y más de 20 revisados a compañeros.",
            en: "Merged 95+ pull requests and reviewed 20+ from teammates.",
          },
          {
            es: "Trato directo con clientes para definir requerimientos y estimaciones de desarrollo.",
            en: "Work directly with clients to define requirements and development estimates.",
          },
        ],
      },
    ],
    tech: ["Python", "Odoo", "FastAPI", "PostgreSQL", "Claude API", "React", "NestJS", "Next.js", "TypeScript", "CFDI 4.0", "Docker", "GitHub Actions"],
  },
  {
    id: "flama",
    org: "Flama Agency",
    host: "flama.agency",
    url: "https://appbeperfect.com",
    state: "COMPLETED",
    title: { es: "Desarrollador Full Stack", en: "Full Stack Developer" },
    period: { es: "nov 2025 — ago 2026", en: "Nov 2025 — Aug 2026" },
    mode: { es: "Remoto · Freelance", en: "Remote · Freelance" },
    groups: [
      {
        bullets: [
          {
            es: "Codesarrollé, en un equipo de tres, un sistema de gestión para un spa de 10 personas que centraliza expedientes, tratamientos, paquetes y pagos, y que 5 colaboradores usan a diario.",
            en: "Co-developed, in a team of three, a management system for a 10-person spa that centralizes patient records, treatments, packages and payments, used daily by 5 staff members.",
          },
          {
            es: "Implementé una agenda de hasta 25 citas al día con detección de conflictos de salas y personal, validación de disponibilidad y duración dinámica.",
            en: "Implemented scheduling for up to 25 appointments per day with room and staff conflict detection, availability validation and dynamic durations.",
          },
          {
            es: "Integré firma digital desde el dispositivo del paciente con WebSockets, autenticación JWT y almacenamiento en AWS S3.",
            en: "Integrated digital signatures from the patient’s device using WebSockets, JWT authentication and AWS S3 storage.",
          },
          {
            es: "Construí APIs REST y lógica de negocio en Strapi (disponibilidad, pagos, citas y estadísticas de productividad), probadas con Postman y con CI/CD en GitHub Actions.",
            en: "Built REST APIs and business logic in Strapi (availability, payments, appointments and productivity statistics), tested with Postman, with CI/CD in GitHub Actions.",
          },
          {
            es: "Mejoré tablas y vistas adaptables para personal y pacientes.",
            en: "Improved responsive tables and views for staff and patients.",
          },
        ],
      },
    ],
    tech: ["Nuxt", "Vue", "Strapi v5", "TypeScript", "Socket.IO", "WebSockets", "JWT", "MySQL", "AWS S3", "Postman", "GitHub Actions"],
  },
];

export const projects: Project[] = [
  {
    slug: "spa-be-perfect",
    featured: true,
    name: { es: "Spa Be Perfect", en: "Spa Be Perfect" },
    org: { es: "Flama Agency", en: "Flama Agency" },
    role: { es: "Full Stack · equipo de tres", en: "Full Stack · team of three" },
    period: { es: "nov 2025 — ago 2026", en: "Nov 2025 — Aug 2026" },
    summary: {
      es: "Plataforma de gestión para un spa de medicina estética: expedientes clínicos, agenda con detección de conflictos de salas y personal, paquetes de tratamientos y pagos. Incluye firma digital desde el dispositivo del paciente, confirmación en tiempo real y almacenamiento en AWS S3. La usan 5 colaboradores a diario.",
      en: "Management platform for an aesthetic medicine spa: clinical records, scheduling with room and staff conflict detection, treatment packages and payments. Includes digital signatures from patients’ own devices, real-time confirmation and AWS S3 storage. Used daily by 5 staff members.",
    },
    stack: ["Nuxt", "Vue", "TypeScript", "Strapi v5", "JWT", "Socket.IO", "AWS S3", "MySQL"],
    url: "https://appbeperfect.com",
    status: "PROD",
  },
  {
    slug: "redalimenta",
    featured: true,
    name: { es: "RedAlimenta", en: "RedAlimenta" },
    org: { es: "Proyecto universitario", en: "University project" },
    role: { es: "Trazabilidad para bancos de alimentos", en: "Food bank traceability" },
    period: { es: "2026", en: "2026" },
    summary: {
      es: "Plataforma de trazabilidad con un worker outbox que lleva eventos de PostgreSQL a MongoDB con reintentos y escrituras idempotentes, y expone métricas de pendientes, publicados y errores. Desplegada en clústeres de Kubernetes separados para desarrollo y un entorno tipo producción, con pruebas funcionales, de carga y de fallos, y un pipeline de CI/CD.",
      en: "Traceability platform with an outbox worker that moves events from PostgreSQL to MongoDB with retries and idempotent writes, and exposes pending, published and error metrics. Deployed to separate development and production-style Kubernetes clusters with functional, load and failure tests and a CI/CD pipeline.",
    },
    stack: ["Python", "FastAPI", "PostgreSQL", "MongoDB", "React", "Kubernetes", "Prometheus", "Grafana", "Loki"],
    url: "https://github.com/AegisOdin/redalimenta",
    status: "OPEN SOURCE",
  },
  {
    slug: "pubsubber",
    featured: true,
    name: { es: "Pubsubber", en: "Pubsubber" },
    org: { es: "Proyecto personal", en: "Personal project" },
    role: { es: "Chat en tiempo real", en: "Real-time chat" },
    period: { es: "2026", en: "2026" },
    summary: {
      es: "Chat distribuido: diseñé el reparto de mensajes entre varios servidores WebSocket sin estado en Go usando LISTEN/NOTIFY de PostgreSQL, sin un broker de mensajes externo.",
      en: "Distributed chat: I designed message fan-out across multiple stateless Go WebSocket servers using PostgreSQL LISTEN/NOTIFY, with no external message broker.",
    },
    stack: ["Go", "PostgreSQL", "WebSockets", "Next.js", "Docker"],
    url: "https://github.com/AegisOdin/pubsubber",
    status: "OPEN SOURCE",
  },
  {
    slug: "sim-cle",
    featured: true,
    name: { es: "SIM-CLE", en: "SIM-CLE" },
    org: {
      es: "Instituto Tecnológico de Morelia · Depto. de Idiomas",
      en: "Instituto Tecnológico de Morelia · Languages Dept.",
    },
    role: { es: "Full Stack · remoto", en: "Full Stack · remote" },
    period: { es: "ene 2026 — jun 2026", en: "Jan 2026 — Jun 2026" },
    summary: {
      es: "Sistema para inscripciones, grupos y seguimiento de alumnos en los cursos de idiomas de un instituto con más de 6,600 estudiantes. Rehíce el módulo de calificaciones para que los profesores las registren y editen correctamente, y construí con el equipo el registro de entrada de profesores.",
      en: "System for enrollment, groups and student tracking in the language courses of an institute with 6,600+ students. I reworked the grades module so professors can record and edit grades correctly, and built professor check-in with the team.",
    },
    stack: ["PHP", "Laravel", "Livewire", "GitLab"],
    url: "https://sim-cle.morelia.tecnm.mx/login",
    status: "COMPLETED",
  },
  {
    slug: "wiki-tekniu",
    name: { es: "Wiki Tekniu", en: "Wiki Tekniu" },
    org: { es: "Tekniu México", en: "Tekniu México" },
    role: { es: "Full Stack · híbrido", en: "Full Stack · hybrid" },
    period: { es: "mar 2026 — actualidad", en: "Mar 2026 — present" },
    summary: {
      es: "Wiki interna multiempresa para la documentación de los repositorios de Tekniu, con acceso por empresa y rol, editor de texto enriquecido, páginas anidadas y orden con arrastrar y soltar.",
      en: "Internal multi-company wiki for the documentation of Tekniu repositories, with access by company and role, a rich text editor, nested pages and drag-and-drop ordering.",
    },
    stack: ["TypeScript", "Next.js", "NestJS", "PostgreSQL", "JWT"],
    url: "https://wiki.tekniu.org/login?from=%2F",
    status: "INTERNAL",
  },
  {
    slug: "rastreo-envios",
    name: { es: "Rastreo de envíos", en: "Shipment tracking" },
    org: { es: "Empresa de suplementos", en: "Supplements company" },
    role: { es: "Desarrollo Odoo · en equipo", en: "Odoo development · team" },
    period: { es: "2026", en: "2026" },
    summary: {
      es: "Rastreo de envíos dentro de Odoo, codesarrollado con sincronización programada con la API de DHL, indicadores de estado, importación desde Excel y lectura OCR de guías.",
      en: "Shipment tracking inside Odoo, co-developed with scheduled DHL API synchronization, status indicators, Excel import and waybill OCR.",
    },
    stack: ["Odoo 19", "Python", "PostgreSQL", "DHL API", "OCR"],
    status: "PRIVATE",
  },
  {
    slug: "auladata",
    name: { es: "AulaData", en: "AulaData" },
    org: { es: "Proyecto universitario", en: "University project" },
    role: { es: "Gestión de aulas", en: "Classroom management" },
    period: { es: "2026", en: "2026" },
    summary: {
      es: "Gestión de aulas con acceso por roles, migraciones de base de datos, pruebas automatizadas y un flujo de CI en contenedores.",
      en: "Classroom management with role-based access, database migrations, automated tests and a containerized CI workflow.",
    },
    stack: ["Python", "FastAPI", "PostgreSQL", "TypeScript", "Docker"],
    url: "https://github.com/AegisOdin/auladata",
    status: "OPEN SOURCE",
  },
  {
    slug: "reconocimiento-facial",
    name: { es: "Reconocimiento facial", en: "Face recognition" },
    org: { es: "Proyecto universitario", en: "University project" },
    role: { es: "Red neuronal convolucional", en: "Convolutional neural network" },
    period: { es: "2026", en: "2026" },
    summary: {
      es: "CNN entrenada para reconocer a cinco personas desde una cámara web, con detección de rostros, seguimiento y votación por mayoría entre cuadros.",
      en: "CNN trained to recognize five people from a webcam, with face detection, tracking and majority voting across frames.",
    },
    stack: ["Python", "Keras", "OpenCV"],
    status: "PRIVATE",
  },
  {
    slug: "padel-app",
    name: { es: "App de pádel", en: "Padel club app" },
    org: { es: "Club de pádel", en: "Padel club" },
    role: { es: "Cliente móvil", en: "Mobile client" },
    period: { es: "2026", en: "2026" },
    summary: {
      es: "Cliente móvil para reservar canchas y clases, con perfiles de entrenadores y gestión de clases.",
      en: "Mobile client for court bookings and classes, including coach profiles and class management.",
    },
    stack: ["React Native", "Expo", "TypeScript"],
    status: "PRIVATE",
  },
  {
    slug: "portafolio",
    name: { es: "odingarra.dev", en: "odingarra.dev" },
    org: { es: "Proyecto personal", en: "Personal project" },
    role: { es: "Este sitio", en: "This site" },
    period: { es: "2026", en: "2026" },
    summary: {
      es: "Este portafolio, desplegado en Azure Static Web Apps con un pipeline de GitHub Actions que compila, revisa el resultado y crea una vista previa por cada pull request.",
      en: "This portfolio, deployed on Azure Static Web Apps with a GitHub Actions pipeline that builds, checks the output and creates a preview for each pull request.",
    },
    stack: ["Astro", "TypeScript", "Tailwind CSS", "Microsoft Azure", "GitHub Actions"],
    url: "https://github.com/AegisOdin/Portafolio",
    status: "OPEN SOURCE",
  },
];

export const skills: { key: string; label: Text; items: string[] }[] = [
  {
    key: "Languages",
    label: { es: "Lenguajes", en: "Languages" },
    items: ["Python", "SQL", "TypeScript", "JavaScript", "PHP", "Go", "HTML", "CSS"],
  },
  {
    key: "Frontend",
    label: { es: "Frontend", en: "Frontend" },
    items: ["React", "Next.js", "Vue", "Nuxt", "Tailwind CSS", "Livewire", "Astro", "React Native (Expo)"],
  },
  {
    key: "Backend",
    label: { es: "Backend", en: "Backend" },
    items: ["FastAPI", "SQLAlchemy", "NestJS", "Prisma", "Node.js", "Laravel", "Strapi", "REST APIs", "Webhooks", "WebSockets", "Socket.IO", "JWT"],
  },
  {
    key: "Erp",
    label: { es: "ERP y facturación", en: "ERP and invoicing" },
    items: ["Odoo", "Custom modules", "CRM", "Sales", "Inventory", "Portal", "POS", "CFDI 4.0", "XML"],
  },
  {
    key: "Data",
    label: { es: "Datos e IA", en: "Data and AI" },
    items: ["PostgreSQL", "MySQL", "MongoDB", "API ingestion", "Data validation", "Deduplication", "Claude API", "Tool use", "Keras", "OpenCV"],
  },
  {
    key: "DevOps",
    label: { es: "Cloud y DevOps", en: "Cloud and DevOps" },
    items: ["Docker", "Kubernetes", "GitHub Actions", "Linux", "SSH", "Microsoft Azure", "AWS S3", "Prometheus", "Grafana"],
  },
  {
    key: "Practices",
    label: { es: "Prácticas", en: "Practices" },
    items: ["Automated testing", "Code review", "Git", "GitHub", "GitLab", "Postman"],
  },
  {
    key: "Coursework",
    label: { es: "Cursos y proyectos menores", en: "Coursework and smaller projects" },
    items: ["Kotlin", "Java", "C", "C#"],
  },
];

// Skill names that are ordinary words, not product names.
const skillEs: Record<string, string> = {
  "Custom modules": "Módulos a medida",
  Sales: "Ventas",
  Inventory: "Inventario",
  POS: "Punto de venta",
  "API ingestion": "Ingesta por API",
  "Data validation": "Validación de datos",
  Deduplication: "Deduplicación",
  "Tool use": "Uso de herramientas (LLM)",
  "Automated testing": "Pruebas automatizadas",
  "Code review": "Revisión de código",
  "REST APIs": "APIs REST",
};

export const skillName = (item: string, lang: keyof Text) =>
  lang === "es" ? (skillEs[item] ?? item) : item;

/** Flat dictionary merged into i18n.ts; keys match the data-i18n attributes. */
export function cvStrings(lang: keyof Text): Record<string, string> {
  const out: Record<string, string> = {
    "projects.label": `${projects.length} ${lang === "es" ? "ítems" : "items"}`,
    "experience.label": `${experience.length} ${lang === "es" ? "entradas" : "entries"}`,
  };
  for (const p of projects) {
    for (const field of ["name", "org", "role", "period", "summary"] as const) {
      out[`proj-${p.slug}-${field}`] = p[field][lang];
    }
  }
  for (const job of experience) {
    out[`exp-${job.id}-date`] = `[${job.period[lang]}]`;
    out[`exp-${job.id}-title`] = job.title[lang];
    out[`exp-${job.id}-mode`] = job.mode[lang];
    job.highlights?.forEach((h, hi) => {
      out[`exp-${job.id}-h${hi}`] = h[lang];
    });
    if (job.intro) out[`exp-${job.id}-intro`] = job.intro[lang];
    job.groups.forEach((group, gi) => {
      if (group.title) out[`exp-${job.id}-g${gi}`] = group.title[lang];
      group.bullets.forEach((b, bi) => {
        out[`exp-${job.id}-g${gi}-b${bi}`] = b[lang];
      });
    });
  }
  for (const s of skills) {
    out[`skills.${s.key}`] = s.label[lang];
    for (const item of s.items) out[`skill-${item}`] = skillName(item, lang);
  }
  return out;
}
