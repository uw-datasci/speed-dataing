/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-explicit-any */

"use client";

import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "@/store/store";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Logo from "../../../public/images/logo.svg";
import Image from "next/image";
import Link from "next/link";
import axios from "axios";
import {
  FaUsers,
  FaClipboardList,
  FaChartLine,
  FaCalendarAlt,
  FaSearch,
  FaLink,
  FaSync,
  FaEye,
  FaTrash,
  FaSort,
  FaSortUp,
  FaSortDown,
} from "react-icons/fa";

interface Stats {
  totalResponses: number;
  uniqueUsers: number;
  weeklyResponses: number;
  dailyStats: Array<{ date: string; count: number }>;
  recentResponses: Array<any>;
  lastUpdated: string;
}

interface FormResponse {
  id: string;
  uuid: string;
  created_at: string;
  name?: string;
  email?: string;
  [key: string]: any;
}

interface Pagination {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  limit: number;
  hasNext: boolean;
  hasPrev: boolean;
}

const AdminPage = () => {
  const name = useSelector((state: RootState) => state.user.data?.name);
  const [stats, setStats] = useState<Stats | null>(null);
  const [responses, setResponses] = useState<FormResponse[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("created_at");
  const [sortOrder, setSortOrder] = useState("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState("overview");
  const [settings, setSettings] = useState<any[]>([]);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [runningMatching, setRunningMatching] = useState(false);
  const [siteTheme, setSiteTheme] = useState<"default" | "valentines">("default");
  const [pendingTheme, setPendingTheme] = useState<"default" | "valentines">("default");
  const [editingTheme, setEditingTheme] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);
  const [resetConfirm, setResetConfirm] = useState<{ count: number | null } | null>(null);
  const [resetting, setResetting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeText, setWipeText] = useState("");
  const [wiping, setWiping] = useState(false);
  const [totalResponses, setTotalResponses] = useState<number | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetchStats();
    fetchResponses(1, "", "created_at", "desc");
    fetchSettings();
    fetchTheme();
  }, []);

  const fetchStats = async () => {
    setLoadingStats(true);
    try {
      const response = await axios.get("/api/admin/stats");
      setStats(response.data);
    } catch (error) {
      console.error("[Admin Page] Error fetching stats:", error);
    } finally {
      setLoadingStats(false);
    }
  };

  const fetchResponses = async (
    page = 1,
    search = searchTerm,
    sort = sortBy,
    order = sortOrder
  ) => {
    setLoadingResponses(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: "20",
        search,
        sortBy: sort,
        sortOrder: order,
      });

      console.log("[Admin Page] Fetching responses with params:", {
        page,
        search,
        sort,
        order,
      });
      const response = await axios.get(`/api/admin/responses?${params}`);
      console.log("[Admin Page] Responses API response:", {
        responsesCount: response.data.responses?.length,
        pagination: response.data.pagination,
        sampleResponse: response.data.responses?.[0],
      });
      setResponses(response.data.responses);
      setPagination(response.data.pagination);
    } catch (error) {
      console.error("[Admin Page] Error fetching responses:", error);
    } finally {
      setLoadingResponses(false);
    }
  };

  const fetchSettings = async () => {
    try {
      setLoadingSettings(true);
      const response = await axios.get("/api/admin/settings");

      if (response.data.success) {
        // Convert single setting to array format for compatibility
        setSettings([response.data.setting]);
        setTotalResponses(
          typeof response.data.totalResponses === "number" ? response.data.totalResponses : null
        );
        console.log("[Admin Page] Settings fetched:", response.data.setting);
      }
    } catch (error) {
      console.error("[Admin Page] Error fetching settings:", error);
    } finally {
      setLoadingSettings(false);
    }
  };

  const fetchTheme = async () => {
    try {
      const response = await axios.get("/api/theme");
      const theme = response.data.theme as "default" | "valentines";
      setSiteTheme(theme);
      setPendingTheme(theme);
    } catch (error) {
      console.error("[Admin Page] Error fetching theme:", error);
    }
  };

  const startEditingTheme = () => {
    setPendingTheme(siteTheme);
    setEditingTheme(true);
  };

  const cancelEditingTheme = () => {
    setPendingTheme(siteTheme);
    setEditingTheme(false);
  };

  const confirmTheme = async () => {
    if (pendingTheme === siteTheme) {
      setEditingTheme(false);
      return;
    }

    setSavingTheme(true);
    try {
      await axios.put("/api/admin/theme", { theme: pendingTheme });
      setSiteTheme(pendingTheme);
      // Apply immediately in this browser too
      document.documentElement.setAttribute("data-theme", pendingTheme);
      setEditingTheme(false);
    } catch (error) {
      console.error("[Admin Page] Error saving theme:", error);
    } finally {
      setSavingTheme(false);
    }
  };

  const toggleSetting = async (action: string, confirmDelete = false) => {
    // Resetting after matches are released deletes responses, so ask first and show how many.
    if (action === "reset" && getSessionState() === "matches_released" && !confirmDelete) {
      try {
        const { data } = await axios.get("/api/admin/settings");
        setResetConfirm({
          count: typeof data.responsesToDelete === "number" ? data.responsesToDelete : null,
        });
      } catch (error) {
        console.error("[Admin Page] Error counting responses before reset:", error);
        setResetConfirm({ count: null });
      }
      return;
    }

    setActionError(null);
    try {
      const response = await axios.put("/api/admin/settings", { action, confirmDelete });

      if (response.data.success) {
        // Reset and release change responses and history, so refresh everything shown.
        await Promise.all([fetchSettings(), fetchStats(), fetchResponses(1)]);
      }
    } catch (error: any) {
      console.error("[Admin Page] Error executing action:", error);
      // The server refuses out-of-order steps (409) with a readable reason.
      setActionError(error.response?.data?.error || "Action failed");
      await fetchSettings();
    }
  };

  const confirmWipe = async () => {
    setWiping(true);
    setActionError(null);
    try {
      await axios.put("/api/admin/settings", { action: "wipe", confirmText: wipeText });
      setWipeOpen(false);
      setWipeText("");
      await Promise.all([fetchSettings(), fetchStats(), fetchResponses(1)]);
    } catch (error: any) {
      setActionError(error.response?.data?.error || "Wipe failed");
    } finally {
      setWiping(false);
    }
  };

  const deleteResponse = async (id: string) => {
    setDeletingId(id);
    setActionError(null);
    try {
      await axios.delete(`/api/admin/responses/${encodeURIComponent(id)}`);
      setPendingDeleteId(null);
      await Promise.all([fetchResponses(currentPage), fetchStats(), fetchSettings()]);
    } catch (error: any) {
      setActionError(error.response?.data?.error || "Could not delete the response");
    } finally {
      setDeletingId(null);
    }
  };

  const confirmReset = async () => {
    setResetting(true);
    try {
      await toggleSetting("reset", true);
    } finally {
      setResetting(false);
      setResetConfirm(null);
    }
  };

  const runMatchingAlgorithm = async () => {
    try {
      setRunningMatching(true);
      console.log("[Admin Page] Starting matching algorithm...");

      const response = await axios.post("/api/admin/run-matching");

      if (response.data.success) {
        console.log("[Admin Page] Matching completed successfully:", response.data);
        alert(`Matching completed! Generated ${response.data.matchCount} matches.`);
      } else {
        console.log("[Admin Page] Matching completed with message:", response.data.message);
        alert(response.data.message || "Matching completed");
      }
    } catch (error: any) {
      console.error("[Admin Page] Error running matching algorithm:", error);
      alert(
        `Error running matching algorithm: ${error.response?.data?.error || error.message}`
      );
    } finally {
      setRunningMatching(false);
    }
  };

  const getSessionState = (): string => {
    const setting = settings.find((s) => s.key === "session_state");
    return setting ? setting.value : "idle";
  };

  const getSessionStateInfo = () => {
    const state = getSessionState();
    switch (state) {
      case "idle":
        return {
          title: "Session Inactive",
          description: "No form, no matching, no matches visible",
          color: "gray",
          nextAction: "start_form",
          nextActionText: "Start Form",
        };
      case "form_active":
        return {
          title: "Form Active",
          description: "Users can submit form responses",
          color: "green",
          nextAction: "start_matching",
          nextActionText: "Start Matching",
        };
      case "matching_in_progress":
        return {
          title: "Matching in Progress",
          description: "Form locked, algorithm running",
          color: "yellow",
          nextAction: "release_matches",
          nextActionText: "Release Matches",
        };
      case "matches_released":
        return {
          title: "Matches Released",
          description: "Users can view their matches",
          color: "blue",
          nextAction: "reset",
          nextActionText: "Reset Session",
        };
      default:
        return {
          title: "Unknown State",
          description: "Session state is unclear",
          color: "red",
          nextAction: "reset",
          nextActionText: "Reset Session",
        };
    }
  };

  const handleSearch = () => {
    setCurrentPage(1);
    fetchResponses(1, searchTerm, sortBy, sortOrder);
  };

  const handleSort = (field: string) => {
    const newOrder = sortBy === field && sortOrder === "asc" ? "desc" : "asc";
    setSortBy(field);
    setSortOrder(newOrder);
    fetchResponses(currentPage, searchTerm, field, newOrder);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    fetchResponses(page, searchTerm, sortBy, sortOrder);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getSortIcon = (field: string) => {
    if (sortBy !== field) return <FaSort className="text-gray-400" />;
    return sortOrder === "asc" ? (
      <FaSortUp className="text-blue-500" />
    ) : (
      <FaSortDown className="text-blue-500" />
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#E6EFFD]">
      <Navbar />
      <Image src={Logo} alt="Logo" className="w-3/5 lg:w-2/5 h-auto mx-auto py-8" />

      <main className="flex-1 p-6 lg:p-16">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <header className="mb-8">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h1 className="text-3xl lg:text-5xl font-bold text-[#374995] mb-2">
                  Admin Dashboard
                </h1>
                <p className="text-lg text-gray-600">
                  Welcome, <span className="font-semibold text-[#374995]">{name}</span>! Monitor
                  your application data in real-time.
                </p>
              </div>
              <div className="flex gap-3">
                <Link
                  href="/admin/live-ratio"
                  className="bg-white border-2 border-[#374995] text-[#374995] px-4 py-2 rounded-lg hover:bg-[#374995] hover:text-white transition-colors flex items-center gap-2 font-medium"
                >
                  <FaChartLine />
                  View Live Gender Ratio
                </Link>
                <Link
                  href="/admin/manual-pairs"
                  className="bg-white border-2 border-[#374995] text-[#374995] px-4 py-2 rounded-lg hover:bg-[#374995] hover:text-white transition-colors flex items-center gap-2 font-medium"
                >
                  <FaLink />
                  Manual Pairing
                </Link>
                <button
                  onClick={fetchStats}
                  disabled={loadingStats}
                  className="bg-[#374995] text-white px-4 py-2 rounded-lg hover:bg-[#5989fc] transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  <FaSync className={loadingStats ? "animate-spin" : ""} />
                  refresh
                </button>
              </div>
            </div>

            {/* Last Updated */}
            {stats?.lastUpdated && (
              <p className="text-sm text-gray-500">
                Last updated: {formatDate(stats.lastUpdated)}
              </p>
            )}
          </header>

          {/* Tab Navigation */}
          <div className="mb-6">
            <div className="border-b border-gray-200">
              <nav className="-mb-px flex space-x-8">
                <button
                  onClick={() => setActiveTab("overview")}
                  className={`py-2 px-1 border-b-2 font-medium text-sm ${
                    activeTab === "overview"
                      ? "border-[#374995] text-[#374995]"
                      : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                  }`}
                >
                  Overview
                </button>
                <button
                  onClick={() => setActiveTab("responses")}
                  className={`py-2 px-1 border-b-2 font-medium text-sm ${
                    activeTab === "responses"
                      ? "border-[#374995] text-[#374995]"
                      : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                  }`}
                >
                  Form Responses
                </button>
              </nav>
            </div>
          </div>

          {/* Overview Tab */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* Statistics Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="bg-white rounded-lg shadow-lg p-6 border-2 border-[#374995]">
                  <div className="flex items-center">
                    <div className="p-3 rounded-full bg-blue-100">
                      <FaClipboardList className="text-[#374995] text-xl" />
                    </div>
                    <div className="ml-4">
                      <p className="text-sm font-medium text-gray-600">Total Responses</p>
                      <p className="text-2xl font-bold text-[#374995]">
                        {loadingStats ? "..." : stats?.totalResponses || 0}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-lg shadow-lg p-6 border-2 border-[#374995]">
                  <div className="flex items-center">
                    <div className="p-3 rounded-full bg-green-100">
                      <FaUsers className="text-[#374995] text-xl" />
                    </div>
                    <div className="ml-4">
                      <p className="text-sm font-medium text-gray-600">Unique Users</p>
                      <p className="text-2xl font-bold text-[#374995]">
                        {loadingStats ? "..." : stats?.uniqueUsers || 0}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-lg shadow-lg p-6 border-2 border-[#374995]">
                  <div className="flex items-center">
                    <div className="p-3 rounded-full bg-yellow-100">
                      <FaChartLine className="text-[#374995] text-xl" />
                    </div>
                    <div className="ml-4">
                      <p className="text-sm font-medium text-gray-600">This Week</p>
                      <p className="text-2xl font-bold text-[#374995]">
                        {loadingStats ? "..." : stats?.weeklyResponses || 0}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-lg shadow-lg p-6 border-2 border-[#374995]">
                  <div className="flex items-center">
                    <div className="p-3 rounded-full bg-purple-100">
                      <FaCalendarAlt className="text-[#374995] text-xl" />
                    </div>
                    <div className="ml-4">
                      <p className="text-sm font-medium text-gray-600">Today</p>
                      <p className="text-2xl font-bold text-[#374995]">
                        {loadingStats
                          ? "..."
                          : stats?.dailyStats?.[stats.dailyStats.length - 1]?.count || 0}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Session Controls */}
              <div className="bg-white rounded-lg shadow-lg p-6 border-2 border-[#374995]">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-xl font-semibold text-[#374995]">Session Controls</h3>
                  <button
                    onClick={fetchSettings}
                    disabled={loadingSettings}
                    className="bg-[#374995] text-white px-3 py-1 rounded text-sm hover:bg-[#5989fc] transition-colors disabled:opacity-50 flex items-center gap-2"
                  >
                    <FaSync className={loadingSettings ? "animate-spin" : ""} />
                    refresh
                  </button>
                </div>

                {/* Current State Display */}
                <div className="mb-6 p-4 border-2 border-gray-200 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-medium text-gray-900">
                        Current State: {getSessionStateInfo().title}
                      </h4>
                      <p className="text-sm text-gray-600 mt-1">
                        {getSessionStateInfo().description}
                      </p>
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full bg-${getSessionStateInfo().color}-500`}
                    ></div>
                  </div>
                </div>

                {/* Next Action Button */}
                <div className="flex justify-center">
                  <button
                    onClick={() => toggleSetting(getSessionStateInfo().nextAction)}
                    disabled={loadingSettings || resetConfirm !== null}
                    className={`px-6 py-3 rounded-lg font-medium transition-colors ${
                      loadingSettings
                        ? "bg-gray-400 text-gray-600 cursor-not-allowed"
                        : "bg-[#374995] hover:bg-[#5989fc] text-white cursor-pointer"
                    } disabled:opacity-50`}
                  >
                    {loadingSettings ? "Processing..." : getSessionStateInfo().nextActionText}
                  </button>
                </div>

                {/* Reset confirmation - resetting after matches are released deletes responses */}
                {resetConfirm && (
                  <div
                    role="alertdialog"
                    aria-labelledby="reset-confirm-title"
                    aria-describedby="reset-confirm-text"
                    className="mt-4 mx-auto max-w-lg rounded-lg border-2 border-red-300 bg-red-50 p-4"
                  >
                    <h4 id="reset-confirm-title" className="font-semibold text-red-800">
                      Reset this round?
                    </h4>
                    <p id="reset-confirm-text" className="mt-1 text-sm text-red-700">
                      {resetConfirm.count === null
                        ? "This permanently deletes every response that did not opt in to the next round."
                        : `This permanently deletes ${resetConfirm.count} response${
                            resetConfirm.count === 1 ? "" : "s"
                          } that did not opt in to the next round.`}{" "}
                      Current matches and manual pairs are cleared too; match history is kept.
                      This cannot be undone.
                    </p>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setResetConfirm(null)}
                        disabled={resetting}
                        className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={confirmReset}
                        disabled={resetting}
                        className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {resetting ? "Resetting..." : "Delete and reset"}
                      </button>
                    </div>
                  </div>
                )}

                {actionError && (
                  <p role="alert" className="mt-4 text-center text-sm text-red-700">
                    {actionError}
                  </p>
                )}

                {/* Abort an unreleased round without touching responses */}
                {(getSessionState() === "form_active" ||
                  getSessionState() === "matching_in_progress") && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => toggleSetting("reset")}
                      disabled={loadingSettings}
                      className="text-sm text-gray-600 underline hover:text-gray-900 disabled:opacity-50"
                    >
                      Cancel round and return to idle (keeps responses, clears matches and
                      manual pairs)
                    </button>
                  </div>
                )}

                {/* Matching Algorithm Button - Only show when matching_in_progress */}
                {getSessionState() === "matching_in_progress" && (
                  <div className="mt-4 flex justify-center">
                    <button
                      onClick={runMatchingAlgorithm}
                      disabled={runningMatching}
                      className={`px-6 py-3 rounded-lg font-medium transition-colors ${
                        runningMatching
                          ? "bg-yellow-400 text-yellow-600 cursor-not-allowed"
                          : "bg-yellow-500 hover:bg-yellow-600 text-white cursor-pointer"
                      } disabled:opacity-50 flex items-center gap-2`}
                    >
                      {runningMatching ? (
                        <>
                          <FaSync className="animate-spin" />
                          Running Algorithm...
                        </>
                      ) : (
                        <>
                          <FaSync />
                          Run Matching Algorithm
                        </>
                      )}
                    </button>
                  </div>
                )}

                {getSessionState() === "matching_in_progress" && (
                  <p className="mt-2 text-center text-xs text-gray-500">
                    You can re-run matching until you release; match history is saved on
                    release.
                  </p>
                )}

                {/* Danger zone - full wipe for a new season */}
                <div className="mt-6 rounded-lg border border-red-200 p-4">
                  <h4 className="font-medium text-red-800">Delete all responses</h4>
                  <p className="mt-1 text-sm text-gray-600">
                    Removes every response
                    {totalResponses !== null ? ` (${totalResponses})` : ""}, including
                    next-round opt-ins, plus current matches and manual pairs, and returns to
                    idle. Past match history is kept so people are never re-paired.
                  </p>
                  {!wipeOpen ? (
                    <button
                      type="button"
                      onClick={() => setWipeOpen(true)}
                      className="mt-3 px-4 py-2 rounded-lg border border-red-300 text-red-700 hover:bg-red-50"
                    >
                      Delete all responses…
                    </button>
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <label htmlFor="wipe-confirm" className="text-sm text-gray-700">
                        Type <span className="font-mono font-semibold">WIPE</span> to confirm:
                      </label>
                      <input
                        id="wipe-confirm"
                        value={wipeText}
                        onChange={(e) => setWipeText(e.target.value)}
                        autoComplete="off"
                        className="px-3 py-1 border border-gray-300 rounded"
                      />
                      <button
                        type="button"
                        onClick={confirmWipe}
                        disabled={wiping || wipeText !== "WIPE"}
                        className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {wiping ? "Deleting..." : "Delete everything"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWipeOpen(false);
                          setWipeText("");
                        }}
                        disabled={wiping}
                        className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {/* State Flow Indicator */}
                <div className="mt-6">
                  <h4 className="font-medium text-gray-900 mb-3">Session Flow:</h4>
                  <div className="flex items-center justify-between text-sm">
                    <div
                      className={`px-3 py-1 rounded ${
                        getSessionState() === "idle" ? "bg-gray-200" : "bg-gray-100"
                      }`}
                    >
                      Idle
                    </div>
                    <div className="text-gray-400">→</div>
                    <div
                      className={`px-3 py-1 rounded ${
                        getSessionState() === "form_active" ? "bg-green-200" : "bg-gray-100"
                      }`}
                    >
                      Form Active
                    </div>
                    <div className="text-gray-400">→</div>
                    <div
                      className={`px-3 py-1 rounded ${
                        getSessionState() === "matching_in_progress"
                          ? "bg-yellow-200"
                          : "bg-gray-100"
                      }`}
                    >
                      Matching
                    </div>
                    <div className="text-gray-400">→</div>
                    <div
                      className={`px-3 py-1 rounded ${
                        getSessionState() === "matches_released" ? "bg-blue-200" : "bg-gray-100"
                      }`}
                    >
                      Released
                    </div>
                  </div>
                </div>
              </div>

              {/* Theme Control */}
              <div className="relative bg-white rounded-lg shadow-lg p-6 border-2 border-[#374995] overflow-hidden">
                <div
                  className={`transition-all ${
                    editingTheme ? "" : "blur-sm pointer-events-none select-none"
                  }`}
                >
                  <h3 className="text-xl font-semibold text-[#374995] mb-4">Site Theme</h3>
                  <p className="text-sm text-gray-600 mb-5">
                    Applies to all users immediately.
                  </p>
                  <div className="flex gap-4">
                    <button
                      type="button"
                      onClick={() => setPendingTheme("default")}
                      disabled={!editingTheme || savingTheme}
                      className={`flex-1 py-4 rounded-xl border-2 font-semibold transition-all ${
                        pendingTheme === "default"
                          ? "border-[#374995] bg-[#E6EFFD] text-[#374995]"
                          : "border-gray-200 text-gray-500 hover:border-[#374995]"
                      }`}
                    >
                      💙 Default (Blue)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingTheme("valentines")}
                      disabled={!editingTheme || savingTheme}
                      className={`flex-1 py-4 rounded-xl border-2 font-semibold transition-all ${
                        pendingTheme === "valentines"
                          ? "border-[#FF1744] bg-[#FFE9EE] text-[#FF1744]"
                          : "border-gray-200 text-gray-500 hover:border-[#FF1744]"
                      }`}
                    >
                      ❤️ Valentine&apos;s (Red/Pink)
                    </button>
                  </div>
                  {editingTheme && (
                    <div className="flex gap-3 mt-5">
                      <button
                        type="button"
                        onClick={confirmTheme}
                        disabled={savingTheme}
                        className="flex-1 bg-[#374995] text-white py-2.5 rounded-lg font-medium hover:bg-[#5989fc] transition-colors disabled:opacity-50"
                      >
                        {savingTheme ? "Saving…" : "Confirm"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditingTheme}
                        disabled={savingTheme}
                        className="flex-1 bg-gray-500 text-white py-2.5 rounded-lg font-medium hover:bg-gray-600 transition-colors disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
                {!editingTheme && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/40">
                    <button
                      type="button"
                      onClick={startEditingTheme}
                      className="bg-[#374995] text-white px-6 py-2.5 rounded-lg font-medium hover:bg-[#5989fc] transition-colors shadow-md"
                    >
                      Edit Theme
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Responses Tab */}
          {activeTab === "responses" && (
            <div className="space-y-6">
              {/* Search and Filters */}
              <div className="bg-white rounded-lg shadow-lg p-6 border-2 border-[#374995]">
                <div className="flex flex-col md:flex-row gap-4">
                  <div className="flex-1">
                    <div className="relative">
                      <input
                        type="text"
                        placeholder="Search responses..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        onKeyPress={(e) => e.key === "Enter" && handleSearch()}
                        className="w-full pl-10 pr-4 py-2 border-2 border-[#374995] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#374995] focus:ring-opacity-50"
                      />
                      <FaSearch className="absolute left-3 top-3 text-gray-400" />
                    </div>
                  </div>
                  <button
                    onClick={handleSearch}
                    className="bg-[#374995] text-white px-6 py-2 rounded-lg hover:bg-[#5989fc] transition-colors flex items-center gap-2"
                  >
                    <FaSearch />
                    Search
                  </button>
                  <button
                    onClick={() => {
                      setSearchTerm("");
                      fetchResponses(1, "", sortBy, sortOrder);
                    }}
                    className="bg-gray-500 text-white px-6 py-2 rounded-lg hover:bg-gray-600 transition-colors"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Responses Table */}
              <div className="bg-white rounded-lg shadow-lg border-2 border-[#374995]">
                <div className="px-6 py-4 border-b border-gray-200">
                  <h3 className="text-lg font-semibold text-[#374995]">
                    Form Responses ({pagination?.totalCount || 0})
                  </h3>
                </div>

                {loadingResponses ? (
                  <div className="p-8 text-center">
                    <div className="inline-flex items-center">
                      <FaSync className="animate-spin mr-2" />
                      Loading responses...
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th
                              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                              onClick={() => handleSort("id")}
                            >
                              <div className="flex items-center gap-2">
                                ID
                                {getSortIcon("id")}
                              </div>
                            </th>
                            <th
                              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                              onClick={() => handleSort("name")}
                            >
                              <div className="flex items-center gap-2">
                                Name
                                {getSortIcon("name")}
                              </div>
                            </th>
                            <th
                              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                              onClick={() => handleSort("email")}
                            >
                              <div className="flex items-center gap-2">
                                Email
                                {getSortIcon("email")}
                              </div>
                            </th>
                            <th
                              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                              onClick={() => handleSort("program")}
                            >
                              <div className="flex items-center gap-2">
                                Program
                                {getSortIcon("program")}
                              </div>
                            </th>
                            <th
                              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                              onClick={() => handleSort("year")}
                            >
                              <div className="flex items-center gap-2">
                                Year
                                {getSortIcon("year")}
                              </div>
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {responses.map((response, index) => (
                            <tr key={response.id || index} className="hover:bg-gray-50">
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {response.id || "N/A"}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {response.name || "N/A"}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {response.email || "N/A"}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {response.program || "N/A"}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {response.year || "N/A"}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                                <button
                                  className="text-[#374995] hover:text-[#5989fc] mr-3"
                                  onClick={() => {
                                    console.log("View response details:", response);
                                    // You can add a modal or expandable row here
                                  }}
                                >
                                  <FaEye />
                                </button>
                                {pendingDeleteId === response.id ? (
                                  <span className="inline-flex items-center gap-2">
                                    <span className="text-gray-700">Delete?</span>
                                    <button
                                      className="text-red-600 hover:text-red-800 disabled:opacity-50"
                                      onClick={() => deleteResponse(response.id)}
                                      disabled={deletingId === response.id}
                                    >
                                      {deletingId === response.id ? "Deleting..." : "Yes"}
                                    </button>
                                    <button
                                      className="text-gray-500 hover:text-gray-700"
                                      onClick={() => setPendingDeleteId(null)}
                                      disabled={deletingId === response.id}
                                    >
                                      No
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    className="text-red-500 hover:text-red-700"
                                    aria-label={`Delete response from ${response.name || response.email || "participant"}`}
                                    title="Delete this response (also removes their manual pair and current match)"
                                    onClick={() => setPendingDeleteId(response.id)}
                                  >
                                    <FaTrash />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {activeTab === "responses" && actionError && (
                      <p role="alert" className="px-6 py-3 text-sm text-red-700">
                        {actionError}
                      </p>
                    )}

                    {/* Pagination */}
                    {pagination && pagination.totalPages > 1 && (
                      <div className="px-6 py-4 border-t border-gray-200">
                        <div className="flex items-center justify-between">
                          <div className="text-sm text-gray-700">
                            Showing {(pagination.currentPage - 1) * pagination.limit + 1} to{" "}
                            {Math.min(
                              pagination.currentPage * pagination.limit,
                              pagination.totalCount
                            )}{" "}
                            of {pagination.totalCount} results
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handlePageChange(pagination.currentPage - 1)}
                              disabled={!pagination.hasPrev}
                              className="px-3 py-1 border border-gray-300 rounded-md text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                            >
                              Previous
                            </button>
                            <span className="px-3 py-1 text-sm">
                              Page {pagination.currentPage} of {pagination.totalPages}
                            </span>
                            <button
                              onClick={() => handlePageChange(pagination.currentPage + 1)}
                              disabled={!pagination.hasNext}
                              className="px-3 py-1 border border-gray-300 rounded-md text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                            >
                              Next
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default AdminPage;
