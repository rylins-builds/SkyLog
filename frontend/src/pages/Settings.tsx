/**
 * Settings.tsx — Application settings page for SkyLog.
 *
 * Provides a central UI for users to configure:
 *  - Theme: system / light / dark mode
 *  - Page visibility: toggle optional pages (Currency, FAA 8710) on/off
 *  - Column visibility: show/hide individual columns in the Logbook table
 *  - User settings: change username, change password
 *  - Multi-user mode: admin-only toggle to enable/disable the login page
 *  - CSV import/export: download all flights as CSV, or upload a CSV to bulk-import
 *
 * Settings are persisted to localStorage for fast loading and synced to the backend
 * API (via saveVisibilityToApi / loadVisibilityFromApi) so they survive cache clears
 * and carry across devices when the user is signed in.
 *
 * A custom DOM event ("settingsUpdated") is dispatched whenever settings are saved
 * so that other open tabs/components (e.g. Logbook) can react immediately.
 *
 * Each settings section is a collapsible card that starts closed.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api/client";
import type { Flight } from "../api/types";
import {
  type PageVisibility,
  type ColumnVisibility,
  type RecentFlightsColumns,
  type DashboardSections,
  DEFAULT_RECENT_FLIGHTS_COLUMNS,
  isTimeCategoryColumn,
  withVisibleTimeCategoriesOnly,
  saveVisibilityToApi,
  loadVisibilityFromApi,
  saveRecentFlightsColumnsToApi,
  loadRecentFlightsColumnsFromApi,
  loadDashboardSectionsFromApi,
  saveDashboardSectionsToApi,
  getDefaultDashboardLayout,
  loadSettings as loadSettingsFromStorage,
} from "../api/settings";
import { type ThemeMode, getThemeMode, setThemeMode, clearThemeMode } from "../api/theme";

// ── Types ────────────────────────────────────────────────────────────────────

/** The aggregate settings object held in local component state. */
interface SettingsState {
  pageVisibility: PageVisibility;
  columnVisibility: ColumnVisibility;
  username: string;
  showLoginPage: boolean;
}

// ── Collapsible Section wrapper ──────────────────────────────────────────────

function CollapsibleSection({
  title,
  defaultOpen = false,
  alwaysOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  alwaysOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const isOpen = alwaysOpen || open;
  return (
    <div className="bg-white rounded-xl shadow-md mb-6 border border-gray-100 dark:bg-zinc-900 dark:border-zinc-400 animate-fade-in">
      {alwaysOpen ? (
        <div className="w-full px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
        </div>
      ) : (
        <button
          onClick={() => setOpen(!open)}
          className="w-full flex items-center justify-between px-6 py-4 text-left"
        >
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
          <svg
            className={`w-5 h-5 text-gray-400 dark:text-gray-500 transition-transform ${isOpen ? "rotate-180" : ""}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      )}
      {isOpen && <div className="px-6 pb-6">{children}</div>}
    </div>
  );
}

// ── Component ────────────────────────────────────────────────────────────────

export default function Settings() {
  // ── Local state ──────────────────────────────────────────────────────────

  /** All mutable settings fields, initialised with sensible defaults. */
  const [settings, setSettings] = useState<SettingsState>({
    pageVisibility: {
      currency: true,
      FAA8710: true,
    },
    columnVisibility: {
      date: true,
      pilotInCommand: true,
      aircraftType: true,
      aircraftReg: true,
      departure: true,
      arrival: true,
      departureTime: true,
      arrivalTime: true,
      totalTime: true,
      selTime: true,
      sesTime: true,
      melTime: true,
      mesTime: true,
      helicopterTime: true,
      gyroplaneTime: true,
      poweredLiftTime: true,
      gliderTime: true,
      balloonTime: true,
      airshipTime: true,
      soloTime: true,
      picTime: true,
      sicTime: true,
      dualTime: true,
      instructorTime: true,
      xcountryTime: true,
      nightTime: true,
      actInstrumentTime: true,
      simInstrumentTime: true,
      fullFlightSimulatorTime: true,
      flightTrainingDeviceTime: true,
      aviationTrainingDeviceTime: true,
      remarks: true,
      takeoffsDay: true,
      takeoffsNight: true,
      landingsDay: true,
      landingsNight: true,
      precisionApproaches: true,
      nonPrecisionApproaches: true,
      holdingPatterns: true,
      launchType: false,
    },
    username: "",
    showLoginPage: false,
  });

  // ── Multi-user mode state ─────────────────────────────────────────────────

  /** Whether the backend is currently in multi-user mode (login page enabled). */
  const [multiUserMode, setMultiUserMode] = useState(false);

  /** Whether the admin password confirmation modal is visible. */
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  /** When true, the modal is being shown to *enable* multi-user; when false, to *disable* it. */
  const [pendingMultiUser, setPendingMultiUser] = useState(false);

  /** Password entered in the modal. */
  const [modalPassword, setModalPassword] = useState("");

  /** Confirmation password (only shown when enabling). */
  const [modalConfirmPassword, setModalConfirmPassword] = useState("");

  // ── Change-password form state ────────────────────────────────────────────

  /** New password value. */
  const [password, setPassword] = useState("");

  /** New password confirmation (must match `password`). */
  const [confirmPassword, setConfirmPassword] = useState("");

  /** The user's current password (required to authorise the change). */
  const [currentPassword, setCurrentPassword] = useState("");

  // ── Feedback / UI state ───────────────────────────────────────────────────

  /** Transient error message (auto-clears after 3 s). */
  const [error, setError] = useState("");

  /** Transient success message (auto-clears after 3 s). */
  const [success, setSuccess] = useState("");

  /** True while an API call is in-flight (disables buttons and shows spinner). */
  const [isLoading, setIsLoading] = useState(false);

  /** Per-row errors from the last CSV import attempt. */
  const [importErrors, setImportErrors] = useState<{ row: number; error: string }[]>([]);

  /** Whether the import-error detail panel is expanded. */
  const [showImportErrors, setShowImportErrors] = useState(false);

  /** Whether the current user has admin privileges. */
  const [isAdmin, setIsAdmin] = useState(false);

  /** Wipe database multi-step state: 0=idle, 1=confirm text, 2=final confirm, 3=done. */
  const [wipeStep, setWipeStep] = useState(0);

  /** Text input for wipe confirmation. */
  const [wipeConfirmText, setWipeConfirmText] = useState("");

  /** Reset settings multi-step state: 0=idle, 1=warning shown, 2=done. */
  const [resetSettingsStep, setResetSettingsStep] = useState(0);

  /** Current theme mode. */
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => getThemeMode());

  /** Running app version reported by the backend (e.g. "v1.2.0"). */
  const [appVersion, setAppVersion] = useState("");

  /** Default page the app opens to. */
  const [defaultPage, setDefaultPage] = useState("dashboard");

  /** Which columns are shown on the Recent Flights dashboard tile. */
  const [recentFlightsColumns, setRecentFlightsColumns] = useState<RecentFlightsColumns>(() => {
    const loaded = loadSettingsFromStorage();
    return withVisibleTimeCategoriesOnly(loaded.recentFlightsColumns, loaded.columnVisibility);
  });

  /** Which major sections are shown on the Dashboard page. */
  const [dashboardSections, setDashboardSections] = useState<DashboardSections>(
    () => loadSettingsFromStorage().dashboardSections,
  );

  /** Ref to the fixed bottom save bar, used to measure its live height. */
  const bottomBarRef = useRef<HTMLDivElement>(null);

  /** Measured height of the fixed bottom save bar, used as content bottom padding
   *  so the last section (Danger Zone) is never hidden behind the bar — even when
   *  a toast notification makes the bar taller. */
  const [bottomBarHeight, setBottomBarHeight] = useState(80);

  // Keep the page's bottom padding in sync with the floating save bar's actual
  // height (ResizeObserver fires when toasts appear/disappear or the viewport
  // width changes the button height at different breakpoints).
  useEffect(() => {
    const bar = bottomBarRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        setBottomBarHeight(entry.contentRect.height);
      }
    });
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  const handleThemeChange = (mode: ThemeMode) => {
    setThemeMode(mode);
    setThemeModeState(mode);
  };

  const handleDefaultPageChange = async (page: string) => {
    setDefaultPage(page);
    try {
      await api.saveDefaultPage(page);
    } catch {
      // Silently ignore - server will persist on next successful attempt
    }
  };

  /** Execute the database wipe. */
  const handleWipeDatabase = async () => {
    try {
      setIsLoading(true);
      const { deleted } = await api.wipeFlights();
      setWipeStep(3);
      setSuccess(`Deleted ${deleted} flight${deleted !== 1 ? "s" : ""}.`);
      setTimeout(() => setSuccess(""), 5000);
    } catch (e) {
      setError("Failed to delete flights");
      setTimeout(() => setError(""), 3000);
      setWipeStep(0);
      setWipeConfirmText("");
    } finally {
      setIsLoading(false);
    }
  };

  /** Execute the settings reset. */
  const handleResetSettings = async () => {
    try {
      setIsLoading(true);
      // Clear settings from backend
      await api.resetSettings();
      // Clear localStorage
      localStorage.removeItem("flightLogbookSettings");
      // Reset theme to the system default and re-apply it to the DOM
      clearThemeMode();
      setThemeModeState("system");
      // Reset the default landing page back to Dashboard
      setDefaultPage("dashboard");
      // Reset local state to defaults
      const defaults = loadSettingsFromStorage();
      setSettings(prev => ({
        ...prev,
        pageVisibility: defaults.pageVisibility,
        columnVisibility: defaults.columnVisibility,
      }));
      setRecentFlightsColumns(defaults.recentFlightsColumns);
      setDashboardSections(defaults.dashboardSections);
      // Save defaults to backend so they persist
      await saveVisibilityToApi(defaults.pageVisibility, defaults.columnVisibility);
      await saveRecentFlightsColumnsToApi(defaults.recentFlightsColumns);
      await saveDashboardSectionsToApi(defaults.dashboardSections);
      // Reset the dashboard stat-tile layout to its default tile set so
      // custom layouts added via the dashboard customizer are cleared too.
      await api.saveDashboardLayout(getDefaultDashboardLayout());
      // Persist the default landing page (Dashboard) to the backend so the
      // reset survives cache clears and carries across devices.
      await api.saveDefaultPage("dashboard");
      // Notify other components. The settingsReset flag tells mounted pages
      // (e.g. Dashboard) to reload their server-persisted state, since both
      // the backend and localStorage have been wiped back to defaults.
      window.dispatchEvent(new CustomEvent("settingsUpdated", {
        detail: { ...defaults, settingsReset: true },
      }));
      setResetSettingsStep(2);
      setSuccess("All settings have been reset to defaults.");
      setTimeout(() => setSuccess(""), 5000);
    } catch (e) {
      setError("Failed to reset settings");
      setTimeout(() => setError(""), 3000);
      setResetSettingsStep(0);
    } finally {
      setIsLoading(false);
    }
  };

  /** Check whether glider/LTA launch type flights exist and auto-enable column. */
  const checkGliderLaunchType = async () => {
    try {
      const { hasGliderLaunchType: h } = await api.hasGliderLaunchType();
      if (h) {
        // Build the update from the full persisted settings so fields like
        // recentFlightsColumns are preserved (not reset to defaults).
        const current = loadSettingsFromStorage();
        if (!current.columnVisibility.launchType) {
          current.columnVisibility.launchType = true;
          // Persist immediately so Logbook picks it up
          localStorage.setItem("flightLogbookSettings", JSON.stringify(current));
          saveVisibilityToApi(current.pageVisibility, current.columnVisibility).catch(() => {});
          window.dispatchEvent(new CustomEvent("settingsUpdated", { detail: current }));
          setSettings(prev => ({
            ...prev,
            pageVisibility: current.pageVisibility,
            columnVisibility: current.columnVisibility,
          }));
        }
      }
    } catch {
      // Ignore errors
    }
  };

  // ── Initialisation ────────────────────────────────────────────────────────

  useEffect(() => {
    loadSettings();
    api.isAdmin().then(({ isAdmin: admin }) => setIsAdmin(admin)).catch(() => {});
    api.getMultiUserMode().then(({ multiUserMode: mum }) => {
      setMultiUserMode(mum);
    }).catch(() => {});
    checkGliderLaunchType();
    // Load default page preference from backend API only (no localStorage caching)
    api.getDefaultPage().then(({ page }) => {
      setDefaultPage(page);
    }).catch(() => {
      // Fallback: keep the default "dashboard"
    });
    // Re-check when flights are added/imported
    window.addEventListener("flightsUpdated", checkGliderLaunchType);
    api.getVersion().then(({ version }) => setAppVersion(version)).catch(() => {});
    return () => window.removeEventListener("flightsUpdated", checkGliderLaunchType);
  }, []);

  /**
   * Load visibility settings from the backend API first (per-user, survives
   * localStorage clears). Falls back to localStorage if the API is unreachable.
   * Also loads the current username from the API.
   */
  const loadSettings = async () => {
    try {
      const { pageVisibility, columnVisibility } = await loadVisibilityFromApi();
      setSettings(prev => ({
        ...prev,
        pageVisibility,
        columnVisibility,
      }));

      // Load Recent Flights tile column preferences (syncs to localStorage)
      loadRecentFlightsColumnsFromApi().then(setRecentFlightsColumns).catch(() => {});

      // Load Dashboard section visibility preferences (syncs to localStorage)
      loadDashboardSectionsFromApi().then(setDashboardSections).catch(() => {});

      const user = await api.getCurrentUser();
      setSettings(prev => ({ ...prev, username: user.username }));
    } catch (e) {
      // Fallback: load from localStorage
      try {
        const savedSettings = localStorage.getItem("flightLogbookSettings");
        if (savedSettings) {
          const parsed = JSON.parse(savedSettings);
          setSettings(prev => ({ ...prev, ...parsed }));
        }
      } catch {
        // Ignore corrupt localStorage data
      }
      console.error("Failed to load settings:", e);
    }
  };

  // ── Save settings ─────────────────────────────────────────────────────────

  /**
   * Persist the current settings to:
   *  1. localStorage (fast local cache)
   *  2. Backend API (per-user, survives cache clear)
   * Then emit a "settingsUpdated" custom event so other open components react.
   */
  const saveSettings = async () => {
    try {
      setIsLoading(true);
      localStorage.setItem("flightLogbookSettings", JSON.stringify(settings));

      await saveVisibilityToApi(settings.pageVisibility, settings.columnVisibility);
      await saveRecentFlightsColumnsToApi(recentFlightsColumns);
      await saveDashboardSectionsToApi(dashboardSections);

      window.dispatchEvent(new CustomEvent("settingsUpdated", {
        detail: settings,
      }));

      setSuccess("Settings saved successfully!");
      setTimeout(() => setSuccess(""), 3000);
    } catch (e) {
      setError("Failed to save settings");
      setTimeout(() => setError(""), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  // ── Password change ───────────────────────────────────────────────────────

  /**
   * Validate the new-password inputs and send the change request to the API.
   * Requires the current password for authorisation.
   */
  const handlePasswordChange = async () => {
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      setTimeout(() => setError(""), 3000);
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      setTimeout(() => setError(""), 3000);
      return;
    }

    try {
      setIsLoading(true);
      await api.changePassword(currentPassword, password);
      setSuccess("Password changed successfully!");
      setPassword("");
      setConfirmPassword("");
      setCurrentPassword("");
      setTimeout(() => setSuccess(""), 3000);
    } catch (e) {
      setError("Failed to change password");
      setTimeout(() => setError(""), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  // ── Username change ───────────────────────────────────────────────────────

  /** Send the updated username to the API. */
  const handleUsernameChange = async () => {
    try {
      setIsLoading(true);
      await api.updateUsername(settings.username);
      setSuccess("Username updated successfully!");
      setTimeout(() => setSuccess(""), 3000);
    } catch (e) {
      setError("Failed to update username");
      setTimeout(() => setError(""), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  // ── Multi-user mode toggle ────────────────────────────────────────────────

  /**
   * Open the password-confirmation modal before toggling multi-user mode.
   * Enabling requires setting an admin password; disabling requires
   * entering the current admin password.
   */
  const handleToggleMultiUser = async () => {
    const next = !multiUserMode;
    if (next) {
      setPendingMultiUser(true);
      setModalPassword("");
      setModalConfirmPassword("");
      setShowPasswordModal(true);
    } else {
      setPendingMultiUser(false);
      setModalPassword("");
      setModalConfirmPassword("");
      setShowPasswordModal(true);
    }
  };

  /**
   * Submit the password from the modal. If successful the multi-user mode
   * is toggled and the page reloads to apply the change (clearing the token
   * so the auto-login or login page takes over).
   */
  const confirmPasswordModal = async () => {
    if (!modalPassword) {
      setError("Password is required");
      setTimeout(() => setError(""), 3000);
      return;
    }
    if (pendingMultiUser && modalPassword.length < 6) {
      setError("Password must be at least 6 characters");
      setTimeout(() => setError(""), 3000);
      return;
    }

    setShowPasswordModal(false);
    setIsLoading(true);
    try {
      const result = await api.setMultiUserMode(pendingMultiUser, modalPassword);
      setMultiUserMode(result.multiUserMode);

      if (!result.multiUserMode) {
        // Multi-user was turned off — redirect to auto-login
        window.dispatchEvent(new CustomEvent("multiUserModeChanged"));
        localStorage.removeItem("skylog_token");
        window.location.reload();
      } else {
        setSuccess("Multi-user mode enabled! Redirecting to login...");
        setTimeout(() => {
          localStorage.removeItem("skylog_token");
          window.dispatchEvent(new CustomEvent("multiUserModeChanged"));
          window.location.reload();
        }, 1500);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update multi-user mode");
      setTimeout(() => setError(""), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  /** Dismiss the password modal without taking action. */
  const cancelPasswordModal = () => {
    setShowPasswordModal(false);
    setModalPassword("");
    setModalConfirmPassword("");
  };

  // ── CSV export ────────────────────────────────────────────────────────────

  /**
   * Fetch all flights from the API and generate a CSV string in the SkyLog
   * column order. Triggers a browser download via a temporary anchor element.
   * Filename includes the current date.
   */
  const handleExportCSV = async () => {
    try {
      setIsLoading(true);
      const flights = (await api.listFlights()).toSorted(
        (a, b) => a.date.localeCompare(b.date)
      );

      const launchTypeLabels: Record<string, string> = {
        "aero_tow": "Aero-Tow",
        "ground_launch": "Ground Launch",
        "powered_launch": "Powered Launch",
      };

      const headers = [
        "Date", "Pilot in Command", "Aircraft Type", "Registration", "Departure", "Arrival",
        "Departure Time", "Arrival Time", "Total Time", "SEL", "SES", "MEL",
        "MES", "Helicopter", "Gyroplane", "Powered Lift", "Glider", "Balloon", "Airship",
        "Solo", "PIC", "SIC", "Dual Received",
        "Instructor", "Cross Country", "Night", "Actual Instrument",
        "Simulated Instrument", "Full Flight Simulator", "Flight Training Device",
        "Aviation Training Device",
        "Takeoffs Day", "Takeoffs Night", "Landings Day", "Landings Night",
        "Precision Approaches", "Non-Precision Approaches", "Holding Patterns",
        "Glider/Lighter-than-Air Launch Type", "Remarks",
      ];

      const rows = flights.map((flight: Flight) => [
        flight.date,
        flight.pilot_in_command,
        flight.aircraft_type,
        flight.aircraft_reg,
        flight.departure,
        flight.arrival,
        flight.departure_time || "",
        flight.arrival_time || "",
        flight.total_time.toFixed(1),
        flight.sel_time?.toFixed(1) || "0.0",
        flight.ses_time?.toFixed(1) || "0.0",
        flight.mel_time?.toFixed(1) || "0.0",
        flight.mes_time?.toFixed(1) || "0.0",
        flight.helicopter_time?.toFixed(1) || "0.0",
        flight.gyroplane_time?.toFixed(1) || "0.0",
        flight.powered_lift_time?.toFixed(1) || "0.0",
        flight.glider_time?.toFixed(1) || "0.0",
        flight.balloon_time?.toFixed(1) || "0.0",
        flight.airship_time?.toFixed(1) || "0.0",
        flight.solo_time?.toFixed(1) || "0.0",
        flight.pic_time.toFixed(1),
        flight.sic_time.toFixed(1),
        flight.dual_time?.toFixed(1) || "0.0",
        flight.instructor_time?.toFixed(1) || "0.0",
        flight.xcountry_time?.toFixed(1) || "0.0",
        flight.night_time?.toFixed(1) || "0.0",
        flight.act_instrument_time?.toFixed(1) || "0.0",
        flight.sim_instrument_time?.toFixed(1) || "0.0",
        flight.full_flight_simulator_time?.toFixed(1) || "0.0",
        flight.flight_training_device_time?.toFixed(1) || "0.0",
        flight.aviation_training_device_time?.toFixed(1) || "0.0",
        flight.takeoffs_day || 0,
        flight.takeoffs_night || 0,
        flight.landings_day || 0,
        flight.landings_night || 0,
        flight.precision_approaches || 0,
        flight.non_precision_approaches || 0,
        flight.holding_patterns || 0,
        flight.launch_type ? launchTypeLabels[flight.launch_type] || flight.launch_type : "",
        flight.remarks || "",
      ]);

      const csvContent = [
        headers.join(","),
        ...rows.map(row => row.join(",")),
      ].join("\n");

      // Trigger browser download
      const blob = new Blob([csvContent], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `flights_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      setSuccess(`Exported ${flights.length} flights successfully!`);
      setTimeout(() => setSuccess(""), 3000);
    } catch (e) {
      setError("Failed to export flights");
      setTimeout(() => setError(""), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  // ── CSV import (parser + upload) ──────────────────────────────────────────

  /**
   * Parse a single CSV line, respecting double-quote escaping.
   * Handles commas inside quoted fields.
   */
  const parseCSVLine = (line: string): string[] => {
    const fields: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        fields.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    fields.push(current);
    return fields;
  };

  /**
   * Handle file-upload for CSV import. Parses each data row (skipping the header)
   * and calls api.createFlight for each. Collects per-row errors so the user can
   * review which rows failed and why.
   *
   * After import, dispatches a "flightsUpdated" event so other components refresh.
   */
  const handleImportCSV = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setIsLoading(true);
      setImportErrors([]);
      setShowImportErrors(false);
      const text = await file.text();
      const lines = text.split("\n");

      // Skip header row (line 0), process data rows
      const rows = lines.slice(1).filter(line => line.trim());
      let imported = 0;
      let failed = 0;
      const errors: { row: number; error: string }[] = [];

      for (let idx = 0; idx < rows.length; idx++) {
        const line = rows[idx];
        const csvLineNumber = idx + 2; // +2 because we skipped the header (1) and arrays are 0-based
        let values: string[] = [];
        try {
          values = parseCSVLine(line);
          const launchTypeReverseLabels: Record<string, string> = {
            "Aero-Tow": "aero_tow",
            "Ground Launch": "ground_launch",
            "Powered Launch": "powered_launch",
          };

          // Expect 40 columns based on the export format
          if (values.length < 40) {
            const dateHint = values[0] ? ` (date: ${values[0]})` : "";
            errors.push({
              row: csvLineNumber,
              error: `Too few columns (got ${values.length}, need 40).${dateHint}`,
            });
            failed++;
            continue;
          }

          // Parse launch type from human-readable back to snake_case
          const rawLaunchType = values[38].trim();
          const launchType = rawLaunchType ? launchTypeReverseLabels[rawLaunchType] || rawLaunchType : null;

          await api.createFlight({
            date: values[0],
            pilot_in_command: values[1],
            aircraft_type: values[2],
            aircraft_reg: values[3],
            departure: values[4],
            arrival: values[5],
            departure_time: values[6] || null,
            arrival_time: values[7] || null,
            total_time: parseFloat(values[8]) || 0,
            sel_time: parseFloat(values[9]) || 0,
            ses_time: parseFloat(values[10]) || 0,
            mel_time: parseFloat(values[11]) || 0,
            mes_time: parseFloat(values[12]) || 0,
            helicopter_time: parseFloat(values[13]) || 0,
            gyroplane_time: parseFloat(values[14]) || 0,
            powered_lift_time: parseFloat(values[15]) || 0,
            glider_time: parseFloat(values[16]) || 0,
            balloon_time: parseFloat(values[17]) || 0,
            airship_time: parseFloat(values[18]) || 0,
            solo_time: parseFloat(values[19]) || 0,
            pic_time: parseFloat(values[20]) || 0,
            sic_time: parseFloat(values[21]) || 0,
            dual_time: parseFloat(values[22]) || 0,
            instructor_time: parseFloat(values[23]) || 0,
            xcountry_time: parseFloat(values[24]) || 0,
            night_time: parseFloat(values[25]) || 0,
            act_instrument_time: parseFloat(values[26]) || 0,
            sim_instrument_time: parseFloat(values[27]) || 0,
            full_flight_simulator_time: parseFloat(values[28]) || 0,
            flight_training_device_time: parseFloat(values[29]) || 0,
            aviation_training_device_time: parseFloat(values[30]) || 0,
            takeoffs_day: parseInt(values[31]) || 0,
            takeoffs_night: parseInt(values[32]) || 0,
            landings_day: parseInt(values[33]) || 0,
            landings_night: parseInt(values[34]) || 0,
            precision_approaches: parseInt(values[35]) || 0,
            non_precision_approaches: parseInt(values[36]) || 0,
            holding_patterns: parseInt(values[37]) || 0,
            launch_type: launchType,
            remarks: values[39] || null,
          });
          imported++;
        } catch (e) {
          const errMsg = e instanceof Error ? e.message : String(e);
          const dateHint = values?.[0] ? ` (date: ${values[0]})` : "";
          errors.push({
            row: csvLineNumber,
            error: `${errMsg}${dateHint}`,
          });
          failed++;
        }
      }

      event.target.value = "";
      setImportErrors(errors);

      if (failed > 0) {
        setSuccess(`Imported ${imported} flights (${failed} skipped due to errors).`);
        setShowImportErrors(true);
      } else {
        setSuccess(`Successfully imported ${imported} flights!`);
      }
      setTimeout(() => setSuccess(""), 5000);

      // If the import included any glider/LTA flights with launch types,
      // auto-enable the Launch Type column visibility.
      const updatedFlights = await api.listFlights();
      const hasGliderData = updatedFlights.some(f => f.launch_type && (f.glider_time > 0 || f.balloon_time > 0 || f.airship_time > 0));
      if (hasGliderData) {
        const currentSettings = loadSettingsFromStorage();
        if (!currentSettings.columnVisibility.launchType) {
          currentSettings.columnVisibility.launchType = true;
          localStorage.setItem("flightLogbookSettings", JSON.stringify(currentSettings));
          window.dispatchEvent(new CustomEvent("settingsUpdated", { detail: currentSettings }));
          saveVisibilityToApi(currentSettings.pageVisibility, currentSettings.columnVisibility).catch(() => {});
        }
      }

      // Tell other components (e.g. Logbook, Dashboard) to refresh their data
      window.dispatchEvent(new CustomEvent("flightsUpdated", {
        detail: updatedFlights,
      }));
    } catch (e) {
      setError("Failed to import flights. Please check the CSV format.");
      setTimeout(() => setError(""), 3000);
    } finally {
      setIsLoading(false);
    }
  };

  // ── Toggle helpers ────────────────────────────────────────────────────────

  /** Toggle visibility for an optional page (e.g. Currency, FAA 8710). */
  const togglePageVisibility = (page: keyof PageVisibility) => {
    setSettings(prev => ({
      ...prev,
      pageVisibility: {
        ...prev.pageVisibility,
        [page]: !prev.pageVisibility[page],
      },
    }));
  };

  /** Toggle visibility for a single logbook column. */
  const toggleColumnVisibility = (column: keyof ColumnVisibility) => {
    setSettings(prev => ({
      ...prev,
      columnVisibility: {
        ...prev.columnVisibility,
        [column]: !prev.columnVisibility[column],
      },
    }));
  };

  /**
   * Toggle visibility for a single Recent Flights tile column.
   * Time Category columns whose category is hidden in "Time Category
   * Visibility" can never be switched on — they are not available for
   * presentation on the tile.
   */
  const toggleRecentFlightsColumn = (column: keyof RecentFlightsColumns) => {
    setRecentFlightsColumns(prev => {
      // A hidden Time Category must stay off no matter what.
      if (
        isTimeCategoryColumn(column) &&
        !settings.columnVisibility[column as keyof ColumnVisibility]
      ) {
        return prev;
      }
      return { ...prev, [column]: !prev[column] };
    });
  };

  /** Toggle visibility for a major Dashboard section. */
  const toggleDashboardSection = (section: keyof DashboardSections) => {
    setDashboardSections(prev => ({
      ...prev,
      [section]: !prev[section],
    }));
  };

  // ── UI option definitions ─────────────────────────────────────────────────

  /** Column groupings for the visibility settings UI. */
  const columnGroups = [
    {
      title: "Basic Information",
      columns: [
        { key: "pilotInCommand", label: "Pilot in Command" },
        { key: "aircraftType", label: "Aircraft Type" },
        { key: "aircraftReg", label: "Registration" },
        { key: "departure", label: "Departure" },
        { key: "arrival", label: "Arrival" },
        { key: "departureTime", label: "Departure Time" },
        { key: "arrivalTime", label: "Arrival Time" },
      ],
    },
    {
      title: "Time Categories",
      columns: [
        { key: "selTime", label: "Single Engine Land" },
        { key: "sesTime", label: "Single Engine Sea" },
        { key: "melTime", label: "Multi Engine Land" },
        { key: "mesTime", label: "Multi Engine Sea" },
        { key: "helicopterTime", label: "Helicopter" },
        { key: "gyroplaneTime", label: "Gyroplane" },
        { key: "poweredLiftTime", label: "Powered Lift" },
        { key: "gliderTime", label: "Glider" },
        { key: "balloonTime", label: "Balloon" },
        { key: "airshipTime", label: "Airship" },
      ],
    },
    {
      title: "Pilot Time",
      columns: [
        { key: "soloTime", label: "Solo" },
        { key: "picTime", label: "PIC" },
        { key: "sicTime", label: "SIC" },
        { key: "dualTime", label: "Dual Received" },
        { key: "instructorTime", label: "Instructor" },
      ],
    },
    {
      title: "Special Categories",
      columns: [
        { key: "xcountryTime", label: "Cross Country Time" },
        { key: "nightTime", label: "Night" },
        { key: "actInstrumentTime", label: "Actual Instrument" },
        { key: "simInstrumentTime", label: "Simulated Instrument" },
        { key: "fullFlightSimulatorTime", label: "Full Flight Simulator" },
        { key: "flightTrainingDeviceTime", label: "Flight Training Device" },
        { key: "aviationTrainingDeviceTime", label: "Aviation Training Device" },
      ],
    },
    {
      title: "Takeoffs & Landings",
      columns: [
        { key: "takeoffsDay", label: "Day Takeoffs" },
        { key: "takeoffsNight", label: "Night Takeoffs" },
        { key: "landingsDay", label: "Day Landings" },
        { key: "landingsNight", label: "Night Landings" },
      ],
    },
    {
      title: "Instrument Procedures",
      columns: [
        { key: "precisionApproaches", label: "Precision Approaches" },
        { key: "nonPrecisionApproaches", label: "Non-Precision Approaches" },
        { key: "holdingPatterns", label: "Holding Patterns" },
      ],
    },
    {
      title: "Other",
      columns: [
        { key: "launchType", label: "Glider/Lighter-than-Air Launch Type" },
        { key: "remarks", label: "Remarks" },
      ],
    },
  ];

  /** Core pages that are always visible and cannot be toggled off. */
  const corePages = [
    { key: "dashboard", label: "Dashboard" },
    { key: "logbook", label: "Logbook" },
    { key: "settings", label: "Settings" },
    { key: "newFlight", label: "New Flight" },
  ];

  /**
   * Column groupings for the Recent Flights tile settings UI.
   * Mirrors the Logbook's visible data columns so users can pick any
   * category their logbook presents.
   */
  const recentFlightsColumnGroups: {
    title: string;
    columns: { key: keyof RecentFlightsColumns; label: string }[];
  }[] = [
    {
      title: "Basic Information",
      columns: [
        { key: "date", label: "Date" },
        { key: "pilotInCommand", label: "Pilot in Command" },
        { key: "aircraftType", label: "Aircraft Type" },
        { key: "aircraftReg", label: "Registration" },
        { key: "departure", label: "From" },
        { key: "arrival", label: "To" },
      ],
    },
    {
      title: "Time Categories",
      columns: [
        { key: "totalTime", label: "Total Time" },
        { key: "selTime", label: "Single Engine Land" },
        { key: "sesTime", label: "Single Engine Sea" },
        { key: "melTime", label: "Multi Engine Land" },
        { key: "mesTime", label: "Multi Engine Sea" },
        { key: "helicopterTime", label: "Helicopter" },
        { key: "gyroplaneTime", label: "Gyroplane" },
        { key: "poweredLiftTime", label: "Powered Lift" },
        { key: "gliderTime", label: "Glider" },
        { key: "balloonTime", label: "Balloon" },
        { key: "airshipTime", label: "Airship" },
      ],
    },
    {
      title: "Pilot Time",
      columns: [
        { key: "soloTime", label: "Solo" },
        { key: "picTime", label: "PIC" },
        { key: "sicTime", label: "SIC" },
        { key: "dualTime", label: "Dual Received" },
        { key: "instructorTime", label: "Instructor" },
      ],
    },
    {
      title: "Special Categories",
      columns: [
        { key: "xcountryTime", label: "Cross Country Time" },
        { key: "nightTime", label: "Night" },
        { key: "actInstrumentTime", label: "Actual Instrument" },
        { key: "simInstrumentTime", label: "Simulated Instrument" },
        { key: "fullFlightSimulatorTime", label: "Full Flight Simulator" },
        { key: "flightTrainingDeviceTime", label: "Flight Training Device" },
        { key: "aviationTrainingDeviceTime", label: "Aviation Training Device" },
      ],
    },
    {
      title: "Takeoffs & Landings",
      columns: [
        { key: "takeoffsDay", label: "Day Takeoffs" },
        { key: "takeoffsNight", label: "Night Takeoffs" },
        { key: "landingsDay", label: "Day Landings" },
        { key: "landingsNight", label: "Night Landings" },
      ],
    },
    {
      title: "Instrument Procedures",
      columns: [
        { key: "precisionApproaches", label: "Precision Approaches" },
        { key: "nonPrecisionApproaches", label: "Non-Precision Approaches" },
        { key: "holdingPatterns", label: "Holding Patterns" },
      ],
    },
    {
      title: "Other",
      columns: [
        { key: "launchType", label: "Glider/Lighter-than-Air Launch Type" },
        { key: "remarks", label: "Remarks" },
      ],
    },
  ];

  /** Build a RecentFlightsColumns object with every column set to true. */
  const allRecentFlightsOn = (): RecentFlightsColumns => {
    const result = {} as RecentFlightsColumns;
    for (const group of recentFlightsColumnGroups) {
      for (const { key } of group.columns) {
        result[key] = true;
      }
    }
    return result;
  };

  /** Build a RecentFlightsColumns object with every column set to false. */
  const allRecentFlightsOff = (): RecentFlightsColumns => {
    const result = {} as RecentFlightsColumns;
    for (const group of recentFlightsColumnGroups) {
      for (const { key } of group.columns) {
        result[key] = false;
      }
    }
    return result;
  };

  // ── Render ────────────────────────────────────────────────────────────────

  // Reserve space at the bottom of the scrollable content equal to the floating
  // save bar's measured height (plus breathing room) so the final section never
  // sits underneath it. Uses an inline style so the value tracks the live height.
  const contentBottomPadding = bottomBarHeight + 16;

  return (
    <div
      className="p-4 sm:p-8 w-[95%] mx-auto animate-fade-in dark:bg-zinc-800"
      style={{ paddingBottom: contentBottomPadding }}
    >
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Settings</h1>
        {appVersion && (
          <p className="text-sm font-mono text-gray-400 dark:text-gray-500 mt-1">
            SkyLog {appVersion}
          </p>
        )}
      </div>

      {/* ── Theme (always expanded) ──────────────────────────────────────────── */}
      <div className="bg-white rounded-xl shadow-md mb-6 border border-gray-100 dark:bg-zinc-900 dark:border-zinc-400 animate-fade-in">
        <div className="px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Theme</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Choose your preferred appearance for SkyLog.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {([
              { value: "system" as ThemeMode, label: "System Theme", icon: "🖥️", desc: "Follow your device setting" },
              { value: "light" as ThemeMode, label: "Light Mode", icon: "☀️", desc: "Always light" },
              { value: "dark" as ThemeMode, label: "Dark Mode", icon: "🌙", desc: "Always dark" },
            ]).map(({ value, label, icon, desc }) => (
              <button
                key={value}
                onClick={() => handleThemeChange(value)}
                className={`flex items-center gap-3 p-4 rounded-lg border-2 transition-colors text-left ${
                  themeMode === value
                    ? "border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-900/30"
                    : "border-gray-200 bg-gray-50 hover:bg-gray-100 dark:border-zinc-400 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                }`}
              >
                <span className="text-2xl">{icon}</span>
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">{label}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Default Page (always expanded) ─────────────────────────────────── */}
      <div className="bg-white rounded-xl shadow-md mb-6 border border-gray-100 dark:bg-zinc-900 dark:border-zinc-400 animate-fade-in">
        <div className="px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Default Page</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Choose which page SkyLog opens to when you launch the app.
          </p>
          <div className="flex flex-wrap gap-3">
            {([
              { value: "dashboard", label: "Dashboard", icon: "✈️" },
              { value: "logbook", label: "Logbook", icon: "📖" },
              { value: "currency", label: "Currency", icon: "📊", hidden: !settings.pageVisibility.currency },
              { value: "FAA8710", label: "FAA 8710", icon: "📋", hidden: !settings.pageVisibility.FAA8710 },
              { value: "settings", label: "Settings", icon: "⚙️" },
              { value: "add", label: "New Flight", icon: "➕" },
            ]).filter(opt => !opt.hidden).map(({ value, label, icon }) => (
              <button
                key={value}
                onClick={() => handleDefaultPageChange(value)}
                className={`flex-1 min-w-[140px] flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors ${
                  defaultPage === value
                    ? "border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-900/30"
                    : "border-gray-200 bg-gray-50 hover:bg-gray-100 dark:border-zinc-400 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                }`}
              >
                <span className="text-2xl">{icon}</span>
                <span className="text-xs font-medium text-gray-900 dark:text-white text-center">{label}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-3">
            {defaultPage === "dashboard" && "You'll land on the Dashboard with your stat tiles and recent flights."}
            {defaultPage === "logbook" && "You'll land on the Logbook with your flight records table."}
            {defaultPage === "add" && "You'll land on the New Flight form ready to log a flight."}
            {defaultPage === "currency" && "You'll land on the Currency tracker showing your current status."}
            {defaultPage === "FAA8710" && "You'll land on the FAA 8710 aeronautical experience summary."}
            {defaultPage === "settings" && "You'll land on Settings to customize the app."}
          </p>
        </div>
      </div>

      {/* ── Page Visibility ─────────────────────────────────────────────────── */}
      <CollapsibleSection title="Page Visibility">
        {/* Core pages — always on, rendered as informational cards */}
        <div className="mb-4">
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
            Core Pages (always visible)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {corePages.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-zinc-800 rounded-lg">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
                <span className="text-xs px-2 py-1 bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300 rounded-full">
                  Always On
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Togglable optional pages */}
        <div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
            Optional Pages (toggle visibility)
          </p>
          <div className="space-y-3">
            {Object.entries(settings.pageVisibility).map(([page, visible]) => (
              <div key={page} className="flex items-center justify-between">
                <label className="text-gray-700 dark:text-gray-300 capitalize">
                  {page === "FAA8710" ? "FAA 8710" : page.replace(/([A-Z])/g, ' $1').trim()}
                </label>
                {/* Custom toggle switch */}
                <button
                  onClick={() => togglePageVisibility(page as keyof PageVisibility)}
                  className={`relative w-12 h-6 rounded-full transition-colors ${
                    visible ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"
                  }`}
                >
                  <span
                    className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                      visible ? "left-7" : "left-1"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* ── Time Category Visibility ─────────────────────────────────────────── */}
      <CollapsibleSection title="Time Category Visibility">
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
          Show or hide time categories in the Logbook and New Flight form
        </p>

        {columnGroups.map((group, groupIndex) => (
          <div key={groupIndex} className="mb-6 last:mb-0">
            <h3 className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-3 border-b border-gray-200 dark:border-zinc-400 pb-2">
              {group.title}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {group.columns.map(({ key, label }) => {
                const columnKey = key as keyof ColumnVisibility;
                const isVisible = settings.columnVisibility[columnKey];
                return (
                  <button
                    key={key}
                    onClick={() => toggleColumnVisibility(columnKey)}
                    aria-pressed={isVisible}
                    className={`flex items-center justify-between gap-2 w-full px-3 py-2 rounded-lg border-2 transition-colors text-left ${
                      isVisible
                        ? "bg-blue-50 border-blue-500 dark:bg-blue-900/30 dark:border-blue-400"
                        : "bg-gray-50 border-gray-200 hover:bg-gray-100 dark:bg-zinc-800 dark:border-zinc-400 dark:hover:bg-zinc-700"
                    }`}
                  >
                    <span className="text-sm font-medium text-gray-900 dark:text-white min-w-0">{label}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-full shrink-0 ${
                        isVisible
                          ? "bg-blue-600 text-white"
                          : "bg-gray-300 text-gray-700 dark:bg-zinc-600 dark:text-gray-300"
                      }`}
                    >
                      {isVisible ? "On" : "Off"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Bulk show/hide buttons */}
        <div className="mt-4 pt-4 border-t border-gray-200 dark:border-zinc-400 flex flex-wrap gap-3">
          <button
            onClick={() => {
              const allVisible = Object.keys(settings.columnVisibility).reduce((acc, key) => {
                acc[key as keyof ColumnVisibility] = true;
                return acc;
              }, {} as ColumnVisibility);
              setSettings(prev => ({ ...prev, columnVisibility: allVisible }));
            }}
            className="text-sm px-3 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition-colors dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600"
          >
            Show All
          </button>
          <button
            onClick={() => {
              const allHidden = Object.keys(settings.columnVisibility).reduce((acc, key) => {
                acc[key as keyof ColumnVisibility] = false;
                return acc;
              }, {} as ColumnVisibility);
              setSettings(prev => ({ ...prev, columnVisibility: allHidden }));
            }}
            className="text-sm px-3 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition-colors dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600"
          >
            Hide All
          </button>
        </div>
      </CollapsibleSection>

      {/* ── Dashboard Settings ─────────────────────────────────────────────── */}
      <CollapsibleSection title="Dashboard Settings">
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
          Customize how your Dashboard looks and behaves.
        </p>

        {/* ── Display Sections ──────────────────────────────────────────────── */}
        <div className="mb-6 rounded-xl border border-gray-200 dark:border-zinc-400 bg-gray-50 dark:bg-zinc-800/50 p-4 sm:p-5">
          <h3 className="text-base font-medium text-gray-700 dark:text-gray-300 mb-1">
            Display Sections
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Toggle which sections of the Dashboard are shown.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {([
              { key: "statTiles" as const, label: "Stat Tiles", desc: "Small stat cards at the top", icon: "📊" },
              { key: "recentFlights" as const, label: "Recent Flights", desc: "Your most recent flights table", icon: "✈️" },
              { key: "aircraftTotals" as const, label: "Aircraft Totals", desc: "Totals by aircraft type", icon: "🛩️" },
            ]).map(({ key, label, desc, icon }) => {
              const isShown = dashboardSections[key];
              return (
                <button
                  key={key}
                  onClick={() => toggleDashboardSection(key)}
                  aria-pressed={isShown}
                  className={`flex items-center justify-between gap-2 w-full px-3 py-2 rounded-lg border-2 transition-colors text-left ${
                    isShown
                      ? "bg-blue-50 border-blue-500 dark:bg-blue-900/30 dark:border-blue-400"
                      : "bg-gray-50 border-gray-200 hover:bg-gray-100 dark:bg-zinc-800 dark:border-zinc-400 dark:hover:bg-zinc-700"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-lg shrink-0">{icon}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{label}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{desc}</p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-full shrink-0 ${
                      isShown
                        ? "bg-blue-600 text-white"
                        : "bg-gray-300 text-gray-700 dark:bg-zinc-600 dark:text-gray-300"
                    }`}
                  >
                    {isShown ? "On" : "Off"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Recent Flights Columns ──────────────────────────────────────────── */}
        <div className="rounded-xl border border-gray-200 dark:border-zinc-400 bg-gray-50 dark:bg-zinc-800/50 p-4 sm:p-5">
          <h3 className="text-base font-medium text-gray-700 dark:text-gray-300 mb-1">
            Recent Flights Columns
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Choose which columns appear in the "Recent Flights" table on your Dashboard.
          </p>

          <div>
            {recentFlightsColumnGroups.map((group) => (
              <div key={group.title} className="mb-6 last:mb-0">
                <h4 className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-3 border-b border-gray-200 dark:border-zinc-400 pb-2">
                  {group.title}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {group.columns.map(({ key, label }) => {
                    const isOn = recentFlightsColumns[key];
                    return (
                      <button
                        key={key}
                        onClick={() => toggleRecentFlightsColumn(key)}
                        aria-pressed={isOn}
                        className={`flex items-center justify-between gap-2 w-full px-3 py-2 rounded-lg border-2 transition-colors text-left ${
                          isOn
                            ? "bg-blue-50 border-blue-500 dark:bg-blue-900/30 dark:border-blue-400"
                            : "bg-gray-50 border-gray-200 hover:bg-gray-100 dark:bg-zinc-800 dark:border-zinc-400 dark:hover:bg-zinc-700"
                        }`}
                      >
                        <span className="text-sm font-medium text-gray-900 dark:text-white min-w-0">{label}</span>
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded-full shrink-0 ${
                            isOn
                              ? "bg-blue-600 text-white"
                              : "bg-gray-300 text-gray-700 dark:bg-zinc-600 dark:text-gray-300"
                          }`}
                        >
                          {isOn ? "On" : "Off"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Bulk show/hide buttons */}
            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-zinc-400 flex flex-wrap gap-3">
              <button
                onClick={() => setRecentFlightsColumns(allRecentFlightsOn())}
                className="text-sm px-3 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition-colors dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600"
              >
                Show All
              </button>
              <button
                onClick={() => setRecentFlightsColumns(allRecentFlightsOff())}
                className="text-sm px-3 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition-colors dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600"
              >
                Hide All
              </button>
              <button
                onClick={() => setRecentFlightsColumns({ ...DEFAULT_RECENT_FLIGHTS_COLUMNS })}
                className="text-sm px-3 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition-colors dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600"
              >
                Reset to Defaults
              </button>
            </div>
          </div>
        </div>

        {/* Future dashboard settings (e.g. tile layout defaults, default sort order) go here. */}
      </CollapsibleSection>

      {/* ── User Settings ───────────────────────────────────────────────────── */}
      <CollapsibleSection title="User Settings" alwaysOpen>
        {/* Username */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Username</label>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
            <input
              type="text"
              value={settings.username}
              onChange={(e) => setSettings(prev => ({ ...prev, username: e.target.value }))}
              className="w-full sm:flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-zinc-800 dark:border-zinc-400 dark:text-white"
            />
            <button
              onClick={handleUsernameChange}
              disabled={isLoading}
              className="w-full sm:w-auto px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              Update
            </button>
          </div>
        </div>

        {/* Password change */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Change Password
          </label>
          <div className="space-y-3">
            <input
              type="password"
              placeholder="Current Password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-zinc-800 dark:border-zinc-400 dark:text-white"
            />
            <input
              type="password"
              placeholder="New Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-zinc-800 dark:border-zinc-400 dark:text-white"
            />
            <input
              type="password"
              placeholder="Confirm New Password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-zinc-800 dark:border-zinc-400 dark:text-white"
            />
            <button
              onClick={handlePasswordChange}
              disabled={isLoading}
              className="w-full py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              Change Password
            </button>
          </div>
        </div>

        {/* Multi-user mode toggle — only visible to admins */}
        {isAdmin && (
          <div className="pt-4 border-t border-gray-200 dark:border-zinc-400">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Multi-User Mode
            </label>
            <div className="flex items-start sm:items-center justify-between gap-4">
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {multiUserMode
                  ? "Login page is active. Users sign in to access SkyLog."
                  : "Login page is disabled. You are automatically signed in as admin."}
              </span>
              <button
                onClick={handleToggleMultiUser}
                className={`relative w-12 h-6 rounded-full shrink-0 transition-colors ${
                  multiUserMode ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"
                }`}
              >
                <span
                  className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                    multiUserMode ? "left-7" : "left-1"
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </CollapsibleSection>

      {/* ── Password confirmation modal (multi-user toggle) ────────────────── */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white dark:bg-zinc-800 rounded-2xl shadow-xl border-2 border-black p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
              {pendingMultiUser ? "Enable Multi-User Mode" : "Disable Multi-User Mode"}
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
              {pendingMultiUser
                ? "Set an admin password to secure the login page. Other users can create their own accounts."
                : "Enter your admin password to disable multi-user mode."}
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Admin Password
                </label>
                <input
                  type="password"
                  value={modalPassword}
                  onChange={(e) => setModalPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-4 py-2 border-2 border-black rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-zinc-700 dark:text-white dark:border-zinc-400"
                  autoFocus
                />
              </div>
              {pendingMultiUser && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    value={modalConfirmPassword}
                    onChange={(e) => setModalConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full px-4 py-2 border-2 border-black rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-zinc-700 dark:text-white dark:border-zinc-400"
                  />
                </div>
              )}
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={cancelPasswordModal}
                className="flex-1 py-2 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors dark:bg-zinc-600 dark:text-white dark:hover:bg-zinc-500"
              >
                Cancel
              </button>
              <button
                onClick={confirmPasswordModal}
                className="flex-1 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CSV Management ─────────────────────────────────────────────────── */}
      <CollapsibleSection title="CSV Management" alwaysOpen>
        <div className="flex flex-col sm:flex-row gap-4">
          {/* Export button */}
          <div className="flex-1">
            <button
              onClick={handleExportCSV}
              disabled={isLoading}
              className="w-full py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
            >
              <div className="flex items-center justify-center gap-2">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Export Flights (CSV)
              </div>
            </button>
          </div>

          {/* Import button */}
          <div className="flex-1">
            <label className="block w-full">
              <div className="w-full py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-center cursor-pointer">
                <div className="flex items-center justify-center gap-2">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  Import Flights (CSV)
                </div>
              </div>
              <input
                type="file"
                accept=".csv"
                onChange={handleImportCSV}
                className="hidden"
                disabled={isLoading}
              />
            </label>
          </div>
        </div>

        {/* CSV format hint */}
        <div className="mt-3 p-3 bg-gray-50 rounded-lg dark:bg-zinc-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            <strong>CSV Format:</strong> Date, Pilot in Command, Aircraft Type, Registration, Departure, Arrival,
            Departure Time, Arrival Time, Total Time, SEL, SES, MEL, MES, Helicopter, Gyroplane,
            Powered Lift, Glider, Balloon, Airship, Solo, PIC, SIC, Dual Received, Instructor,
            Cross Country, Night, Actual Instrument, Simulated Instrument, Full Flight Simulator,
            Flight Training Device, Aviation Training Device,
            Takeoffs Day, Takeoffs Night, Landings Day, Landings Night, Precision Approaches,
            Non-Precision Approaches, Holding Patterns,
            Launch Type, Remarks
          </p>
        </div>
      </CollapsibleSection>

      {/* ── Reset Settings ───────────────────────────────────────────────── */}
      <CollapsibleSection title="Reset Settings" alwaysOpen>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
          Restore all settings (theme, default page, page visibility, column visibility, currency thresholds, and dashboard settings) to their factory defaults.
          Your flight data, account, and password will not be affected.
        </p>

        {resetSettingsStep === 0 && (
          <div className="space-y-3">
            <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg dark:bg-yellow-900/30 dark:border-yellow-700">
              <p className="text-sm text-yellow-800 dark:text-yellow-300 font-medium flex items-center gap-2">
                <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                This will reset your page visibility, column visibility, currency thresholds, and dashboard settings to their original defaults.
              </p>
            </div>
            <button
              onClick={() => setResetSettingsStep(1)}
              className="w-full py-2 bg-yellow-500 text-white rounded-lg font-medium hover:bg-yellow-600 transition-colors"
            >
              Reset Settings to Defaults
            </button>
          </div>
        )}

        {resetSettingsStep === 1 && (
          <div className="space-y-3">
            <div className="p-3 bg-yellow-100 border border-yellow-300 rounded-lg dark:bg-yellow-900/50 dark:border-yellow-700">
              <p className="text-sm text-yellow-800 dark:text-yellow-300 font-bold flex items-center gap-2">
                <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Are you sure?
              </p>
              <p className="text-sm text-yellow-700 dark:text-yellow-400 mt-1">
                This will restore defaults for page visibility, column visibility, currency thresholds, and dashboard settings.
                Your flight records, username, and password will remain unchanged.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setResetSettingsStep(0); }}
                className="flex-1 py-2 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors dark:bg-zinc-600 dark:text-white dark:hover:bg-zinc-500"
              >
                Cancel
              </button>
              <button
                onClick={handleResetSettings}
                disabled={isLoading}
                className="flex-1 py-2 bg-yellow-500 text-white rounded-lg font-medium hover:bg-yellow-600 transition-colors disabled:opacity-50"
              >
                {isLoading ? "Resetting..." : "Yes, Reset Settings"}
              </button>
            </div>
          </div>
        )}

        {resetSettingsStep === 2 && (
          <div className="p-3 bg-green-100 border border-green-300 rounded-lg dark:bg-green-900/30 dark:border-green-700">
            <p className="text-sm text-green-700 dark:text-green-300 font-medium flex items-center gap-2">
              <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Settings have been reset to defaults.
            </p>
          </div>
        )}
      </CollapsibleSection>

      {/* ── Danger Zone (Wipe Database) ────────────────────────────────────── */}
      <CollapsibleSection title="Danger Zone" alwaysOpen>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
          Permanently delete all flight records for your account. This action cannot be undone.
        </p>

        {wipeStep === 0 && (
          <div className="space-y-3">
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg dark:bg-red-900/30 dark:border-red-800">
              <p className="text-sm text-red-700 dark:text-red-400 font-medium flex items-center gap-2">
                <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                This will permanently delete every flight in your logbook. Your settings and account will be preserved.
              </p>
            </div>
            <button
              onClick={() => setWipeStep(1)}
              className="w-full py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors"
            >
              Delete All Flights
            </button>
          </div>
        )}

        {wipeStep === 1 && (
          <div className="space-y-3">
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg dark:bg-red-900/30 dark:border-red-800">
              <p className="text-sm text-red-700 dark:text-red-400 font-medium">
                Type <span className="font-bold">DELETE</span> below and click confirm to permanently erase your entire flight log.
              </p>
            </div>
            <input
              type="text"
              value={wipeConfirmText}
              onChange={(e) => setWipeConfirmText(e.target.value)}
              placeholder='Type "DELETE" to confirm'
              className="w-full px-4 py-2 border border-red-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500 dark:bg-zinc-800 dark:border-red-700 dark:text-white"
            />
            <div className="flex gap-3">
              <button
                onClick={() => { setWipeStep(0); setWipeConfirmText(""); }}
                className="flex-1 py-2 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors dark:bg-zinc-600 dark:text-white dark:hover:bg-zinc-500"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (wipeConfirmText === "DELETE") setWipeStep(2);
                }}
                disabled={wipeConfirmText !== "DELETE"}
                className="flex-1 py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                I Understand, Delete Everything
              </button>
            </div>
          </div>
        )}

        {wipeStep === 2 && (
          <div className="space-y-3">
            <div className="p-3 bg-red-100 border border-red-300 rounded-lg dark:bg-red-900/50 dark:border-red-700">
              <p className="text-sm text-red-800 dark:text-red-300 font-bold flex items-center gap-2">
                <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Final warning — this is permanent.
              </p>
              <p className="text-sm text-red-700 dark:text-red-400 mt-1">
                All flight records will be deleted immediately. Your account, settings, and preferences will remain intact.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setWipeStep(0); setWipeConfirmText(""); }}
                className="flex-1 py-2 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors dark:bg-zinc-600 dark:text-white dark:hover:bg-zinc-500"
              >
                Cancel
              </button>
              <button
                onClick={handleWipeDatabase}
                disabled={isLoading}
                className="flex-1 py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {isLoading ? "Deleting..." : "Yes, Delete Everything"}
              </button>
            </div>
          </div>
        )}

        {wipeStep === 3 && (
          <div className="p-3 bg-green-100 border border-green-300 rounded-lg dark:bg-green-900/30 dark:border-green-700">
            <p className="text-sm text-green-700 dark:text-green-300 font-medium flex items-center gap-2">
              <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              All flights have been deleted successfully.
            </p>
          </div>
        )}
      </CollapsibleSection>

      {/* ── Import error details (expandable panel) ─────────────────────────── */}
      {showImportErrors && importErrors.length > 0 && (
        <div className="mb-6 bg-white rounded-xl shadow-md border border-red-200 dark:bg-zinc-900 dark:border-red-800 animate-fade-in">
          <button
            onClick={() => setShowImportErrors(!showImportErrors)}
            className="w-full flex items-center justify-between p-4 text-left"
          >
            <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
              Import Errors ({importErrors.length})
            </h3>
            <svg
              className={`w-5 h-5 text-red-500 transition-transform ${
                showImportErrors ? "rotate-180" : ""
              }`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          <div className="px-4 pb-4 max-h-64 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-red-100 dark:border-red-900">
                  <th className="text-left py-2 pr-4 text-red-600 dark:text-red-400 font-medium w-20">Row</th>
                  <th className="text-left py-2 text-red-600 dark:text-red-400 font-medium">Error</th>
                </tr>
              </thead>
              <tbody>
                {importErrors.map((err, i) => (
                  <tr key={i} className="border-b border-gray-100 dark:border-zinc-600 last:border-0">
                    <td className="py-2 pr-4 text-gray-500 dark:text-gray-400 font-mono">{err.row}</td>
                    <td className="py-2 text-gray-700 dark:text-gray-300 break-words">{err.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Fixed bottom bar: toasts + Save All Settings (always visible) ────── */}
      {/* The bar is fixed to the viewport so the Save button never scrolls out
          of view. Notifications (success/error) render stacked directly above
          the button inside the same bar. pointer-events-none on the wrapper
          lets clicks pass through the bar's empty areas to content underneath. */}
      {createPortal(
        <div ref={bottomBarRef} className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none">
          <div className="pointer-events-auto bg-white/90 dark:bg-zinc-900/90 backdrop-blur border-t border-gray-200 dark:border-zinc-400 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
            <div className="w-[95%] mx-auto py-3 sm:py-4 flex flex-col gap-3">
              {/* Toast notifications — appear above the Save button */}
              {error && (
                <div className="p-4 bg-red-100 text-red-700 rounded-lg border border-red-200 shadow-md dark:bg-red-900 dark:text-red-300 dark:border-red-800 animate-fade-in">
                  {error}
                </div>
              )}

              {success && (
                <div className="p-4 bg-green-100 text-green-700 rounded-lg border border-green-200 shadow-md dark:bg-green-900 dark:text-green-300 dark:border-green-800 animate-fade-in">
                  {success}
                </div>
              )}

              {/* Save All Settings button — always visible */}
              <button
                onClick={saveSettings}
                disabled={isLoading}
                className="w-full py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 animate-fade-in"
              >
                {isLoading ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      />
                    </svg>
                    Saving...
                  </span>
                ) : (
                  "Save All Settings"
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
