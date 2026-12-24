import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  BriefcaseBusiness,
  CalendarClock,
  ChartNoAxesColumn,
  ClipboardList,
  CreditCard,
  FileText,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu as MenuIcon,
  Package,
  Palette,
  Plus,
  ReceiptText,
  ScrollText,
  Settings2,
  Target,
  Truck,
  UserCog,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { auth, session as store } from "./api.js";
import {
  navigate,
  useRoute,
  migrateLegacyLinks,
  visitId,
} from "./router.js";
import { onLanguage, roleName, t } from "./i18n.js";
import { date } from "./format.js";
import { ErrorBoundary, Menu, ToastProvider } from "./ui.jsx";
import { Find } from "./find.jsx";
import { HelpButton } from "./help.jsx";
import {
  AcceptInvite,
  ForgotPassword,
  LanguageSwitch,
  ResetPassword,
  SignIn,
} from "./auth-screens.jsx";
import { Brand } from "./brand.jsx";
import Landing from "./landing.jsx";
import Dashboard from "./screens/dashboard.jsx";
import { CustomerDetail, CustomerList } from "./screens/customers.jsx";
import {
  QuotationDetail,
  QuotationEditor,
  QuotationList,
} from "./screens/quotations.jsx";
import {
  ProjectDetail,
  ProjectEditor,
  ProjectList,
} from "./screens/projects.jsx";
import TaskList from "./screens/tasks.jsx";
import MyAttendance from "./screens/my-attendance.jsx";
import { MyPayslip, MyPayslips } from "./screens/my-payslips.jsx";
import {
  PayslipDetail,
  PayslipEditor,
  PayslipList,
} from "./screens/payslips.jsx";
import Team from "./screens/team.jsx";
import Account from "./screens/account.jsx";
import Commercial from "./screens/commercial.jsx";
import { VersionIndicator } from "./version-indicator.jsx";
const SystemInformation = React.lazy(() => import("./screens/system.jsx"));
const Platform = React.lazy(() => import("./screens/platform.jsx"));
const Subscription = React.lazy(() => import("./screens/subscription.jsx"));
const Inventory = React.lazy(() => import("./screens/inventory.jsx"));
const Studio = React.lazy(() => import("./screens/studio.jsx"));
const Reports = React.lazy(() => import("./screens/reports.jsx"));
const RecordBook = React.lazy(() => import("./screens/record-book.jsx"));
const PurchaseOrders = React.lazy(() =>
  import("./screens/purchase-orders.jsx"),
);
const SharedDocument = React.lazy(() => import("./screens/document-tools.jsx"));

migrateLegacyLinks();

export const can = (s, ...permissions) =>
  permissions.some((p) => s?.permissions?.includes(p));

/** Menu entries by area of work; an area without an entry the role may open is left out. */
const NAV_GROUPS = [
  {
    items: [
      { path: "/dashboard", label: "nav.dashboard", icon: LayoutDashboard },
      {
        path: "/reports",
        label: "nav.reports",
        icon: ChartNoAxesColumn,
        permission: ["reports.view", "invoices.view", "payments.view", "balances.view"],
      },
    ],
  },
  {
    title: "nav.group.sales",
    items: [
      {
        path: "/customers",
        label: "nav.customers",
        icon: Users,
        permission: "customers.view",
      },
      {
        path: "/leads",
        label: "nav.leads",
        icon: Target,
        permission: "leads.view",
      },
      {
        path: "/quotations",
        label: "nav.quotations",
        icon: FileText,
        permission: "quotations.view",
      },
      {
        path: "/commercial",
        label: "nav.commercial",
        icon: ReceiptText,
        permission: "invoices.view",
      },
    ],
  },
  {
    title: "nav.group.stock",
    items: [
      {
        path: "/inventory",
        label: "nav.inventory",
        icon: Package,
        permission: "inventory.view",
      },
      {
        path: "/suppliers",
        label: "nav.suppliers",
        icon: Truck,
        permission: "suppliers.view",
      },
      {
        path: "/purchase-orders",
        label: "nav.purchaseOrders",
        icon: ClipboardList,
        permission: "purchase_orders.view",
      },
    ],
  },
  {
    title: "nav.group.work",
    items: [
      {
        path: "/projects",
        label: "nav.projects",
        icon: BriefcaseBusiness,
        permission: "projects.view",
      },
      {
        path: "/tasks",
        label: "nav.tasks",
        icon: ListTodo,
        permission: "tasks.view",
      },
    ],
  },
  {
    title: "nav.group.mine",
    items: [
      {
        path: "/my-attendance",
        label: "nav.myAttendance",
        icon: CalendarClock,
        permission: "attendance.view_own",
      },
      {
        path: "/my-payslips",
        label: "nav.myPayslips",
        icon: Wallet,
        permission: "payroll.view_own",
      },
    ],
  },
  {
    title: "nav.group.company",
    items: [
      {
        path: "/payslips",
        label: "nav.payslips",
        icon: ScrollText,
        permission: "payroll.view",
      },
      {
        path: "/documents",
        label: "nav.documents",
        icon: Palette,
        permission: "documents.view",
      },
      {
        path: "/team",
        label: "nav.team",
        icon: UserCog,
        permission: "users.manage",
      },
      {
        path: "/billing",
        label: "nav.billing",
        icon: CreditCard,
        permission: "billing.view",
      },
      {
        path: "/platform",
        label: "nav.platform",
        icon: Settings2,
        platform: true,
      },
    ],
  },
];
/** What the "New" menu starts, each only for the people allowed to do it. */
const QUICK = [
  {
    href: "/commercial?new=1",
    label: "quick.invoice",
    icon: ReceiptText,
    permission: ["invoices.create", "invoices.issue", "invoices.view"],
  },
  {
    href: "/quotations/new",
    label: "dashboard.newQuotation",
    icon: FileText,
    permission: "quotations.create",
  },
  {
    href: "/customers?new=1",
    label: "dashboard.newCustomer",
    icon: Users,
    permission: "customers.create",
  },
  {
    href: "/inventory?new=1",
    label: "quick.product",
    icon: Package,
    permission: ["inventory.receive", "inventory.view"],
  },
  {
    href: "/projects/new",
    label: "dashboard.newProject",
    icon: BriefcaseBusiness,
    permission: "projects.create",
  },
];
const permitted = (s, item) =>
  item.platform
    ? s.permissions.some((p) => p.startsWith("platform."))
    : [item.permission ?? []].flat().every((p) => s.permissions.includes(p));

function useSession() {
  const [value, setValue] = useState(store.get());
  useEffect(() => store.subscribe(setValue), []);
  return value;
}

export default function PilotApp() {
  const [, setLanguageTick] = useState(0);
  useEffect(() => onLanguage(() => setLanguageTick((n) => n + 1)), []);
  return (
    <ToastProvider>
      <Suspense
        fallback={
          <div className="px-boot" role="status">
            {t("common.loading")}
          </div>
        }
      >
        <Router />
      </Suspense>
    </ToastProvider>
  );
}

function Router() {
  const route = useRoute();
  const current = useSession();
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    if (!current?.accessToken) return;
    let live = true,
      latest = 0;
    const refresh = () => {
      const version = ++latest;
      auth
        .me()
        .then((profile) => {
          if (
            live &&
            version === latest &&
            store.get()?.organization?.id === current.organization.id &&
            store.get()?.user?.id === current.user.id
          )
            store.set({ ...store.get(), ...profile });
        })
        .catch(() => {});
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("operix:permissions-stale", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("operix:permissions-stale", refresh);
    };
  }, [current?.organization?.id, current?.user?.id, !!current?.accessToken]);

  // Re-read the authoritative profile (permissions, branches, MFA policy) on load.
  useEffect(() => {
    if (!current?.accessToken) {
      setVerified(false);
      return;
    }
    let live = true;
    auth
      .me()
      .then((profile) => {
        if (!live) return;
        store.set({ ...store.get(), ...profile });
        setVerified(true);
      })
      .catch(() => live && store.set(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    current?.accessToken ? current.organization?.id + current.user?.id : null,
  ]);

  const [first] = route.segments;
  if (first === "shared-document" && route.query.access === "link")
    return (
      <main className="px-content">
        <SharedDocument token={route.query.token} external />
      </main>
    );
  if (first === "shared-document" && !current?.accessToken)
    return (
      <SignIn
        redirectTo={`/shared-document?${new URLSearchParams(route.query)}`}
      />
    );
  if (first === "accept-invite")
    return <AcceptInvite token={route.query.token} />;
  if (first === "reset-password")
    return <ResetPassword token={route.query.token} />;
  if (!current?.accessToken) {
    // Public landing only at the bare root; every other route (including deep
    // links to app screens) asks to sign in.
    if (!first) return <Landing />;
    if (first === "forgot-password") return <ForgotPassword />;
    if (first !== "login") return <LoginRedirect />;
    const notice = {
      reset: t("auth.resetDone"),
      invited: t("auth.inviteDone"),
    }[route.query.notice];
    return <SignIn notice={notice} />;
  }
  if (!verified)
    return (
      <div className="px-boot" role="status">
        <Brand light />
        <span>{t("common.verifyingSession")}</span>
      </div>
    );
  if (!first || first === "login" || first === "forgot-password")
    return <DashboardRedirect />;
  return <Shell session={current} route={route} />;
}

function LoginRedirect() {
  useEffect(() => navigate("/login", { replace: true }), []);
  return null;
}

function DashboardRedirect() {
  useEffect(() => navigate("/dashboard", { replace: true }), []);
  return null;
}

function Shell({ session, route }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [roleError, setRoleError] = useState("");
  const switchRole = async (roleId) => {
    setSwitching(true);
    setRoleError("");
    try {
      const profile = await auth.switchRole(roleId);
      store.set({ ...store.get(), ...profile });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setRoleError(err.message);
    } finally {
      setSwitching(false);
    }
  };
  const groups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => permitted(session, item)),
      })).filter((group) => group.items.length),
    [session.permissions],
  );
  const nav = groups.flatMap((group) => group.items);
  const [first, second] = route.segments;
  const mfaGate = session.mfaEnrollmentRequired;
  useEffect(() => setMenuOpen(false), [route.path]);
  const menuButton = useRef(null);
  const closeButton = useRef(null);
  useEffect(() => {
    if (!menuOpen) return undefined;
    closeButton.current?.focus();
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  useEffect(() => {
    document.title = `${t(nav.find((n) => `/${first ?? ""}` === n.path)?.label ?? "nav.account")} · Operix`;
  });

  const signOut = async () => {
    try {
      await auth.logout();
    } catch {
      /* the local session is cleared regardless */
    }
    store.set(null);
    navigate("/login", { replace: true });
  };

  let screen;
  if (mfaGate || first === "account")
    screen = (
      <Account session={session} required={mfaGate} onSignOut={signOut} />
    );
  else if (first === "dashboard") screen = <Dashboard session={session} />;
  else if (first === "admin" && second === "system" && can(session, "platform.health.view")) screen = <SystemInformation />;
  else if (first === "customers" && can(session, "customers.view"))
    screen = second ? (
      <CustomerDetail id={second} session={session} />
    ) : (
      <CustomerList session={session} query={route.query} />
    );
  else if (
    first === "commercial" &&
    can(session, "invoices.view", "documents.view")
  )
    screen = <Commercial session={session} query={route.query} />;
  else if (first === "documents" && can(session, "documents.view"))
    screen = <Studio session={session} route={route} />;
  else if (first === "billing" && can(session, "billing.view"))
    screen = <Subscription session={session} />;
  else if (first === "inventory" && can(session, "inventory.view"))
    screen = <Inventory session={session} query={route.query} />;
  else if (first === "reports" && nav.some((n) => n.path === "/reports"))
    screen = <Reports session={session} />;
  else if (first === "leads" && can(session, "leads.view"))
    screen = <RecordBook book="leads" session={session} query={route.query} />;
  else if (first === "suppliers" && can(session, "suppliers.view"))
    screen = (
      <RecordBook book="suppliers" session={session} query={route.query} />
    );
  else if (
    first === "purchase-orders" &&
    can(session, "purchase_orders.view")
  )
    screen = <PurchaseOrders session={session} query={route.query} />;
  else if (
    first === "platform" &&
    session.permissions.some((p) => p.startsWith("platform."))
  )
    screen = <Platform session={session} />;
  else if (first === "shared-document" && can(session, "documents.view"))
    screen = <SharedDocument token={route.query.token} />;
  else if (first === "quotations" && can(session, "quotations.view"))
    screen =
      second === "new" ? (
        <QuotationEditor session={session} query={route.query} />
      ) : route.segments[2] === "edit" ? (
        <QuotationEditor session={session} id={second} />
      ) : second ? (
        <QuotationDetail id={second} session={session} />
      ) : (
        <QuotationList session={session} query={route.query} />
      );
  else if (first === "projects" && can(session, "projects.view"))
    screen =
      second === "new" ? (
        <ProjectEditor session={session} query={route.query} />
      ) : route.segments[2] === "edit" ? (
        <ProjectEditor session={session} id={second} />
      ) : second ? (
        <ProjectDetail id={second} session={session} />
      ) : (
        <ProjectList session={session} query={route.query} />
      );
  else if (first === "tasks" && can(session, "tasks.view"))
    screen = <TaskList session={session} query={route.query} />;
  else if (first === "my-attendance" && can(session, "attendance.view_own"))
    screen = <MyAttendance session={session} />;
  else if (first === "my-payslips" && can(session, "payroll.view_own"))
    screen = second ? (
      <MyPayslip id={second} session={session} />
    ) : (
      <MyPayslips session={session} />
    );
  else if (first === "payslips" && can(session, "payroll.view"))
    screen =
      second === "new" && can(session, "payroll.process") ? (
        <PayslipEditor session={session} />
      ) : route.segments[2] === "edit" && can(session, "payroll.process") ? (
        <PayslipEditor session={session} id={second} />
      ) : second ? (
        <PayslipDetail id={second} session={session} />
      ) : (
        <PayslipList session={session} />
      );
  else if (first === "team" && can(session, "users.manage"))
    screen = <Team session={session} />;
  else
    screen = (
      <div className="px-state">
        <b>{t("common.notFound")}</b>
        <a className="px-btn px-btn-secondary" href="/dashboard">
          {t("nav.dashboard")}
        </a>
      </div>
    );

  const initials =
    `${session.user.firstName?.[0] ?? ""}${session.user.lastName?.[0] ?? ""}`.toUpperCase();
  return (
    <div className="px-shell">
      <a
        className="px-skip"
        href="#px-main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("px-main")?.focus();
        }}
      >
        {t("common.skipToContent")}
      </a>
      <aside id="px-sidebar" className={`px-sidebar ${menuOpen ? "open" : ""}`}>
        <div className="px-sidebar-top">
          <Brand light />
          <button
            type="button"
            ref={closeButton}
            className="px-icon-btn px-close-menu"
            onClick={() => setMenuOpen(false)}
            aria-label={t("common.closeMenu")}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="px-workspace">
          <small>{t("nav.workspace")}</small>
          <b>{session.organization.name}</b>
          <span>
            {session.branches?.length
              ? session.branches.map((b) => b.name).join(" · ")
              : ""}
          </span>
        </div>
        <nav aria-label={t("nav.primary")}>
          {!mfaGate &&
            groups.map(({ title, items }) => (
              <React.Fragment key={title ?? "home"}>
                {title && <p className="px-nav-title">{t(title)}</p>}
                {items.map(({ path, label, icon: Icon }) => {
                  const active = `/${first}` === path;
                  return (
                    <a
                      key={path}
                      href={path}
                      className={active ? "active" : ""}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon aria-hidden="true" />
                      <span>{t(label)}</span>
                    </a>
                  );
                })}
              </React.Fragment>
            ))}
          <a
            href="/account"
            className={first === "account" || mfaGate ? "active" : ""}
            aria-current={first === "account" ? "page" : undefined}
          >
            <UserRound aria-hidden="true" />
            <span>{t("nav.account")}</span>
          </a>
        </nav>
        <div className="px-profile">
          <span className="px-avatar" aria-hidden="true">
            {initials}
          </span>
          <div>
            <b>
              {session.user.firstName} {session.user.lastName}
            </b>
            <span>{roleName(session.role) ?? t("common.noRole")}</span>
          </div>
          <button
            type="button"
            className="px-icon-btn"
            onClick={signOut}
            aria-label={t("nav.signOut")}
            title={t("nav.signOut")}
          >
            <LogOut aria-hidden="true" />
          </button>
        </div>
        <VersionIndicator session={session} />
      </aside>
      {menuOpen && (
        <div
          className="px-scrim"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <div className="px-main-wrap">
        <header className="px-topbar">
          <button
            type="button"
            ref={menuButton}
            className="px-icon-btn px-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="px-sidebar"
            onClick={() => setMenuOpen(true)}
            aria-label={t("common.openMenu")}
          >
            <MenuIcon aria-hidden="true" />
          </button>
          <div className="px-topbar-brand">
            <Brand />
          </div>
          {!mfaGate && (
            <>
              <Find
                pages={nav.map((item) => ({ ...item, label: t(item.label) }))}
              />
              <Menu
                label={t("quick.new")}
                icon={Plus}
                items={
                  session.subscriptionNotice?.readOnly
                    ? []
                    : QUICK.filter((item) => permitted(session, item)).map(
                        (item) => ({ ...item, label: t(item.label) }),
                      )
                }
              />
            </>
          )}
          <details className="px-role-menu">
            <summary>
              {session.user.firstName} {session.user.lastName} /{" "}
              {roleName(session.role)}
            </summary>
            <div className="px-role-panel">
              <b>
                {session.user.firstName} {session.user.lastName}
              </b>
              <label>
                {t("nav.activeRole")}
                <select
                  aria-label={t("nav.activeRole")}
                  value={session.role?.id ?? ""}
                  disabled={switching}
                  onChange={(e) => switchRole(e.target.value)}
                >
                  {(session.roles ?? [session.role].filter(Boolean)).map(
                    (r) => (
                      <option key={r.id} value={r.id}>
                        {roleName(r)}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <p>
                {t("team.branches")}:{" "}
                {session.branchIds?.length
                  ? session.branches?.map((b) => b.name).join(", ")
                  : t("team.allBranches")}
              </p>
              {roleError && <p role="alert">{roleError}</p>}
            </div>
          </details>
          <LanguageSwitch />
        </header>
        <main id="px-main" tabIndex={-1} className="px-content">
          {session.subscriptionNotice &&
            (session.subscriptionNotice.readOnly ||
              session.subscriptionNotice.upcoming) && (
              <aside className="px-alert px-alert-warning" role="status">
                <span>
                  {t(
                    session.subscriptionNotice.readOnly
                      ? "billing.readOnlyNotice"
                      : "billing.expiryNotice",
                    {
                      date: date(
                        String(session.subscriptionNotice.endsAt).slice(0, 10),
                      ),
                    },
                  )}
                </span>
                <a href="/billing">{t("nav.billing")}</a>
              </aside>
            )}
          <ErrorBoundary key={`${session.role?.id}:${visitId()}`}>
            <Suspense
              fallback={
                <div className="px-state" role="status">
                  {t("common.loading")}
                </div>
              }
            >
              {screen}
            </Suspense>
          </ErrorBoundary>
        </main>
        {!mfaGate && <HelpButton session={session} path={`/${first ?? ""}`} />}
      </div>
    </div>
  );
}
