"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Construction,
  Copy,
  Droplets,
  FileText,
  Lightbulb,
  MapPin,
  MapPinned,
  Navigation,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Waves,
} from "lucide-react";
import { MOCK_CITIZEN_REPORTS } from "@/data/mockCitizenReports";
import { ISSUE_TYPES, type CitizenReport, type CitizenStatus, type IssueType } from "@/types/citizen-report";
import { CityMap, type MapPoint } from "./city-map";
import { citizenStatus, fromServer, STATUS_RANK, toEvidence } from "@/lib/citizen-sync";
import { getDeviceId, thumbnail } from "@/lib/device";
import type { IntakeResult, ReporterView } from "@/lib/store";
import { useReports } from "@/lib/use-reports";
import { CATEGORIES, CATEGORY_LABEL, LOCALITIES, type Category, type LedgerEntry } from "@/lib/domain";
import { isFulfilled, RTI_DAYS } from "@/lib/compliance";

const STORAGE_KEY = "mng-citizen-reports-v1";
const PHOTO_MAX_BYTES = 120_000; // reports API limit for a photo data URL
const DAILY_QUOTA = 50;
const SEVERITY_NAMES = ["", "Minor", "Low", "Moderate", "Severe", "Critical"] as const;
const DEFAULT_POINT: MapPoint = {
  x: 30,
  y: 42,
  name: "Hampankatta Bus Stand, Mangaluru",
  latitude: 12.8698,
  longitude: 74.843,
};

const PLACES: MapPoint[] = [
  DEFAULT_POINT,
  { x: 28, y: 45, name: "Kodialbail, Mangaluru", latitude: 12.8797, longitude: 74.8389 },
  { x: 59, y: 50, name: "Kankanady Market, Mangaluru", latitude: 12.8724, longitude: 74.8615 },
  { x: 36, y: 35, name: "Pandeshwar, Mangaluru", latitude: 12.8606, longitude: 74.8379 },
  { x: 19, y: 58, name: "Lalbagh, Mangaluru", latitude: 12.8862, longitude: 74.8406 },
  { x: 33, y: 67, name: "Bejai, Mangaluru", latitude: 12.8857, longitude: 74.8517 },
  { x: 24, y: 69, name: "Kadri Park Road, Mangaluru", latitude: 12.8851, longitude: 74.8563 },
  { x: 46, y: 33, name: "Alva's College Main Road, Moodbidri", latitude: 13.0662, longitude: 74.9957 },
  { x: 78, y: 27, name: "Surathkal Junction, Mangaluru", latitude: 13.0068, longitude: 74.7943 },
  { x: 72, y: 67, name: "Pumpwell Circle, Mangaluru", latitude: 12.865, longitude: 74.858 },
];

const ISSUE_META: Record<IssueType, { label: string; plural: string; description: string; Icon: typeof Construction; tone: string; soft: string }> = {
  Pothole: { label: "Road", plural: "Potholes", description: "Potholes and damaged road surfaces", Icon: Construction, tone: "text-orange-600", soft: "bg-orange-50" },
  Garbage: { label: "Garbage", plural: "Garbage", description: "Overflowing bins and litter", Icon: Trash2, tone: "text-emerald-700", soft: "bg-emerald-50" },
  Streetlight: { label: "Light", plural: "Streetlights", description: "Broken or unlit streetlights", Icon: Lightbulb, tone: "text-amber-600", soft: "bg-amber-50" },
  Drain: { label: "Drain", plural: "Drains", description: "Blocked drains and local flooding", Icon: Waves, tone: "text-cyan-700", soft: "bg-cyan-50" },
  Water: { label: "Water", plural: "Water network", description: "Leaks and water supply issues", Icon: Droplets, tone: "text-sky-700", soft: "bg-sky-50" },
  Building: { label: "Building", plural: "Public buildings", description: "Issues at public facilities", Icon: Building2, tone: "text-violet-700", soft: "bg-violet-50" },
};

type View = "home" | "report" | "location" | "review" | "confirmation" | "track" | "resolved" | "rti";
type Language = "en" | "kn";
type StoredCitizenReport = Omit<CitizenReport, "severity"> & { severity?: number };

const KANNADA_COPY: Record<string, string> = {
  "Mangaluru Civic Connect": "ಮಂಗಳೂರು ನಾಗರಿಕ ಸಂಪರ್ಕ",
  "Language": "ಭಾಷೆ",
  "View this page in English": "ಈ ಪುಟವನ್ನು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ನೋಡಿ",
  "View this page in Kannada": "ಈ ಪುಟವನ್ನು ಕನ್ನಡದಲ್ಲಿ ನೋಡಿ",
  "Switch language to Kannada": "ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಿಸಿ",
  "Switch language to English": "ಭಾಷೆಯನ್ನು ಇಂಗ್ಲಿಷ್‌ಗೆ ಬದಲಿಸಿ",
  "MNG Infra home": "MNG Infra ಮುಖಪುಟ",
  "Main navigation": "ಮುಖ್ಯ ನ್ಯಾವಿಗೇಶನ್",
  "Track Issue": "ದೂರು ಸ್ಥಿತಿ",
  "Track": "ಸ್ಥಿತಿ",
  "Report an Issue": "ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ",
  "Report": "ದೂರು",
  "Mangaluru · Dakshina Kannada": "ಮಂಗಳೂರು · ದಕ್ಷಿಣ ಕನ್ನಡ",
  "Report Civic Issues.": "ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳನ್ನು ವರದಿ ಮಾಡಿ.",
  "Make Our City Better.": "ನಮ್ಮ ನಗರವನ್ನು ಉತ್ತಮಗೊಳಿಸಿ.",
  "Report problems like potholes, garbage, or streetlights and track their status in real-time.": "ಗುಂಡಿ, ಕಸ ಅಥವಾ ಬೀದಿ ದೀಪದ ಸಮಸ್ಯೆಗಳನ್ನು ವರದಿ ಮಾಡಿ ಮತ್ತು ಸ್ಥಿತಿಯನ್ನು ತಕ್ಷಣ ತಿಳಿಯಿರಿ.",
  "No account needed · Your report stays on this device": "ಖಾತೆ ಅಗತ್ಯವಿಲ್ಲ · ನಿಮ್ಮ ವರದಿ ಈ ಸಾಧನದಲ್ಲೇ ಉಳಿಯುತ್ತದೆ",
  "Track a Report": "ವರದಿಯ ಸ್ಥಿತಿ ತಿಳಿಯಿರಿ",
  "1-tap demo evidence": "ಒಂದು-ಟ್ಯಾಪ್ ಮಾದರಿ ವರದಿ",
  "Try a sample report": "ಮಾದರಿ ವರದಿಯನ್ನು ಪ್ರಯತ್ನಿಸಿ",
  "Saves to this browser": "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗುತ್ತದೆ",
  "Start with a category": "ವರ್ಗದಿಂದ ಪ್ರಾರಂಭಿಸಿ",
  "What needs attention?": "ಯಾವುದಕ್ಕೆ ಗಮನ ಬೇಕು?",
  "Choose an issue type to get started": "ಪ್ರಾರಂಭಿಸಲು ಸಮಸ್ಯೆಯ ಪ್ರಕಾರವನ್ನು ಆಯ್ಕೆಮಾಡಿ",
  "From your community": "ನಿಮ್ಮ ಸಮುದಾಯದಿಂದ",
  "Recent demo reports": "ಇತ್ತೀಚಿನ ಮಾದರಿ ವರದಿಗಳು",
  "Track one": "ಒಂದರ ಸ್ಥಿತಿ ತಿಳಿಯಿರಿ",
  "A simple way to be heard": "ನಿಮ್ಮ ಮಾತು ತಲುಪಿಸುವ ಸರಳ ವಿಧಾನ",
  "Add a few details, pin the place, then use your report ID to check the demo status whenever you like.": "ಕೆಲವು ವಿವರಗಳನ್ನು ಸೇರಿಸಿ, ಸ್ಥಳವನ್ನು ಗುರುತಿಸಿ, ನಂತರ ವರದಿ ಐಡಿ ಬಳಸಿ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.",
  "Track an issue": "ಸಮಸ್ಯೆಯ ಸ್ಥಿತಿ ತಿಳಿಯಿರಿ",
  "Daily quota": "ದೈನಂದಿನ ಮಿತಿ",
  "left today": "ಇಂದು ಉಳಿದಿದೆ",
  "Reporter trust": "ವರದಿದಾರರ ವಿಶ್ವಾಸ",
  "Standard": "ಸಾಮಾನ್ಯ",
  "Local demo profile": "ಸ್ಥಳೀಯ ಮಾದರಿ ಪ್ರೊಫೈಲ್",
  "Flooded drain": "ನೀರಿನಿಂದ ತುಂಬಿದ ಚರಂಡಿ",
  "Pothole cluster": "ಗುಂಡಿಗಳ ಗುಂಪು",
  "Main pipe leak": "ಮುಖ್ಯ ಪೈಪ್ ಸೋರಿಕೆ",
  "Lights out": "ದೀಪಗಳು ಆರಿವೆ",
  "Clinic roof leak": "ಚಿಕಿತ್ಸಾಲಯದ ಮೇಲ್ಛಾವಣಿ ಸೋರಿಕೆ",
  "Edge washout": "ರಸ್ತೆಯ ಅಂಚು ಕೊಚ್ಚಿಹೋಗಿದೆ",
  "Community map": "ಸಮುದಾಯದ ನಕ್ಷೆ",
  "Illustration of civic reports on a Mangaluru map": "ಮಂಗಳೂರಿನ ನಕ್ಷೆಯಲ್ಲಿ ನಾಗರಿಕ ವರದಿಗಳ ಚಿತ್ರಣ",
  "Mangaluru · 16° north": "ಮಂಗಳೂರು · 16° ಉತ್ತರ",
  "Every report starts with a place": "ಪ್ರತಿ ವರದಿಯೂ ಒಂದು ಸ್ಥಳದಿಂದ ಆರಂಭವಾಗುತ್ತದೆ",
  "Issue details": "ಸಮಸ್ಯೆಯ ವಿವರಗಳು",
  "Pin location": "ಸ್ಥಳ ಗುರುತಿಸಿ",
  "Review": "ಪರಿಶೀಲನೆ",
  "Back": "ಹಿಂದೆ",
  "Step 1 of 3 · Tell us what happened": "ಹಂತ 1 / 3 · ಏನಾಯಿತು ಎಂದು ತಿಳಿಸಿ",
  "Report a New Issue": "ಹೊಸ ಸಮಸ್ಯೆಯನ್ನು ವರದಿ ಮಾಡಿ",
  "A few details help the right civic team understand and verify the problem.": "ಕೆಲವು ವಿವರಗಳು ಸರಿಯಾದ ನಾಗರಿಕ ತಂಡಕ್ಕೆ ಸಮಸ್ಯೆಯನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ಮತ್ತು ಪರಿಶೀಲಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತವೆ.",
  "Issue type": "ಸಮಸ್ಯೆಯ ಪ್ರಕಾರ",
  "Road": "ರಸ್ತೆ",
  "Light": "ಬೀದಿ ದೀಪ",
  "Drain": "ಚರಂಡಿ",
  "Water": "ನೀರು",
  "Building": "ಕಟ್ಟಡ",
  "Potholes": "ರಸ್ತೆ ಗುಂಡಿಗಳು",
  "Garbage": "ಕಸ",
  "Streetlights": "ಬೀದಿ ದೀಪಗಳು",
  "Drains": "ಚರಂಡಿಗಳು",
  "Water network": "ನೀರಿನ ಜಾಲ",
  "Public buildings": "ಸಾರ್ವಜನಿಕ ಕಟ್ಟಡಗಳು",
  "Potholes and damaged road surfaces": "ರಸ್ತೆಯ ಗುಂಡಿಗಳು ಮತ್ತು ಹಾನಿಗೊಂಡ ಮೇಲ್ಮೈಗಳು",
  "Overflowing bins and litter": "ತುಂಬಿ ಹರಿಯುವ ಕಸದ ಬುಟ್ಟಿಗಳು ಮತ್ತು ಕಸ",
  "Broken or unlit streetlights": "ಕೆಟ್ಟುಹೋದ ಅಥವಾ ಉರಿಯದ ಬೀದಿ ದೀಪಗಳು",
  "Blocked drains and local flooding": "ಮುಚ್ಚಿಹೋದ ಚರಂಡಿಗಳು ಮತ್ತು ಸ್ಥಳೀಯ ಪ್ರವಾಹ",
  "Leaks and water supply issues": "ಸೋರಿಕೆಗಳು ಮತ್ತು ನೀರು ಪೂರೈಕೆ ಸಮಸ್ಯೆಗಳು",
  "Issues at public facilities": "ಸಾರ್ವಜನಿಕ ಸೌಲಭ್ಯಗಳಲ್ಲಿನ ಸಮಸ್ಯೆಗಳು",
  "Mangaluru ward / locality": "ಮಂಗಳೂರು ವಾರ್ಡ್ / ಪ್ರದೇಶ",
  "Title": "ಶೀರ್ಷಿಕೆ",
  "e.g. Big pothole near bus stop": "ಉದಾ. ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ದೊಡ್ಡ ಗುಂಡಿ",
  "Severity": "ತೀವ್ರತೆ",
  "Minor": "ಅಲ್ಪ",
  "Low": "ಕಡಿಮೆ",
  "Moderate": "ಮಧ್ಯಮ",
  "Severe": "ಗಂಭೀರ",
  "Critical": "ಅತ್ಯಂತ ಗಂಭೀರ",
  "Field notes": "ಸ್ಥಳದ ವಿವರಗಳು",
  "What is damaged? Since when? Is traffic or hospital access affected?": "ಏನು ಹಾನಿಯಾಗಿದೆ? ಯಾವಾಗಿನಿಂದ? ಸಂಚಾರ ಅಥವಾ ಆಸ್ಪತ್ರೆ ಪ್ರವೇಶಕ್ಕೆ ತೊಂದರೆಯಾಗಿದೆಯೇ?",
  "Photo evidence": "ಛಾಯಾಚಿತ್ರ ಸಾಕ್ಷ್ಯ",
  "(optional)": "(ಐಚ್ಛಿಕ)",
  "Photo added": "ಫೋಟೋ ಸೇರಿಸಲಾಗಿದೆ",
  "Take / upload photo": "ಫೋಟೋ ತೆಗೆಯಿರಿ / ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
  "JPG or PNG · up to 1.3 MB": "JPG ಅಥವಾ PNG · ಗರಿಷ್ಠ 1.3 MB",
  "Selected issue preview": "ಆಯ್ಕೆಮಾಡಿದ ಸಮಸ್ಯೆಯ ಪೂರ್ವವೀಕ್ಷಣೆ",
  "Issue evidence": "ಸಮಸ್ಯೆಯ ಸಾಕ್ಷ್ಯ",
  "Remove photo": "ಫೋಟೋ ತೆಗೆದುಹಾಕಿ",
  "Continue": "ಮುಂದುವರಿಸಿ",
  "Step 2 of 3 · Pin the place": "ಹಂತ 2 / 3 · ಸ್ಥಳವನ್ನು ಗುರುತಿಸಿ",
  "Select Location": "ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ",
  "Search for a landmark, choose a suggested place, or drag the pin to the issue.": "ಹೆಗ್ಗುರುತನ್ನು ಹುಡುಕಿ, ಸೂಚಿಸಿದ ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಗುರುತನ್ನು ಸಮಸ್ಯೆಯ ಸ್ಥಳಕ್ಕೆ ಎಳೆಯಿರಿ.",
  "Search Mangaluru or Moodbidri": "ಮಂಗಳೂರು ಅಥವಾ ಮೂಡಬಿದಿರೆ ಹುಡುಕಿ",
  "Search": "ಹುಡುಕಿ",
  "Use my location": "ನನ್ನ ಸ್ಥಳ ಬಳಸಿ",
  "Zoom and recenter with map controls": "ನಕ್ಷೆಯ ನಿಯಂತ್ರಣಗಳಿಂದ ಜೂಮ್ ಮಾಡಿ ಅಥವಾ ಮರುಕೇಂದ್ರಗೊಳಿಸಿ",
  "Selected location": "ಆಯ್ಕೆಮಾಡಿದ ಸ್ಥಳ",
  "Confirm Location": "ಸ್ಥಳ ದೃಢೀಕರಿಸಿ",
  "Step 3 of 3 · Check before sending": "ಹಂತ 3 / 3 · ಕಳುಹಿಸುವ ಮೊದಲು ಪರಿಶೀಲಿಸಿ",
  "Review & Submit": "ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಸಲ್ಲಿಸಿ",
  "Make sure the details and pinned location look right.": "ವಿವರಗಳು ಮತ್ತು ಗುರುತಿಸಿದ ಸ್ಥಳ ಸರಿಯಾಗಿವೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.",
  "No photo attached": "ಫೋಟೋ ಲಗತ್ತಿಸಿಲ್ಲ",
  "Edit": "ತಿದ್ದುಪಡಿ",
  "Back to location": "ಸ್ಥಳಕ್ಕೆ ಹಿಂತಿರುಗಿ",
  "Submit Report": "ವರದಿ ಸಲ್ಲಿಸಿ",
  "MNG//INFRA · Report lookup": "MNG//INFRA · ವರದಿ ಹುಡುಕಾಟ",
  "Enter your report ID to see the latest demo status and activity timeline.": "ಇತ್ತೀಚಿನ ಮಾದರಿ ಸ್ಥಿತಿ ಮತ್ತು ಚಟುವಟಿಕೆಗಳನ್ನು ನೋಡಲು ನಿಮ್ಮ ವರದಿ ಐಡಿ ನಮೂದಿಸಿ.",
  "Enter Report ID": "ವರದಿ ಐಡಿ ನಮೂದಿಸಿ",
  "Recent reports": "ಇತ್ತೀಚಿನ ವರದಿಗಳು",
  "Choose a report or enter an ID": "ವರದಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಐಡಿ ನಮೂದಿಸಿ",
  "Demo reports are stored in this browser.": "ಮಾದರಿ ವರದಿಗಳು ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.",
  "Citizen portal demo": "ನಾಗರಿಕ ಪೋರ್ಟಲ್ ಮಾದರಿ",
  "Demo reports stay in this browser. No account required.": "ಮಾದರಿ ವರದಿಗಳು ಈ ಬ್ರೌಸರ್‌ನಲ್ಲೇ ಉಳಿಯುತ್ತವೆ. ಖಾತೆ ಅಗತ್ಯವಿಲ್ಲ.",
  "Pending": "ಬಾಕಿ ಇದೆ",
  "Reported": "ವರದಿಯಾಗಿದೆ",
  "Verified": "ಪರಿಶೀಲಿಸಲಾಗಿದೆ",
  "In Progress": "ಕಾರ್ಯ ಪ್ರಗತಿಯಲ್ಲಿದೆ",
  "Resolved": "ಪರಿಹರಿಸಲಾಗಿದೆ",
  "Thank you for helping our city": "ನಮ್ಮ ನಗರಕ್ಕೆ ಸಹಾಯ ಮಾಡಿದ್ದಕ್ಕಾಗಿ ಧನ್ಯವಾದಗಳು",
  "Report Submitted!": "ವರದಿ ಸಲ್ಲಿಸಲಾಗಿದೆ!",
  "Your issue has been reported successfully.": "ನಿಮ್ಮ ಸಮಸ್ಯೆಯನ್ನು ಯಶಸ್ವಿಯಾಗಿ ವರದಿ ಮಾಡಲಾಗಿದೆ.",
  "Your report ID": "ನಿಮ್ಮ ವರದಿ ಐಡಿ",
  "Copy report ID": "ವರದಿ ಐಡಿ ನಕಲಿಸಿ",
  "Copied to clipboard": "ಕ್ಲಿಪ್‌ಬೋರ್ಡ್‌ಗೆ ನಕಲಿಸಲಾಗಿದೆ",
  "Keep this ID to track your report": "ವರದಿಯ ಸ್ಥಿತಿ ತಿಳಿಯಲು ಈ ಐಡಿಯನ್ನು ಉಳಿಸಿಕೊಳ್ಳಿ",
  "Track Status": "ಸ್ಥಿತಿ ತಿಳಿಯಿರಿ",
  "Back to Home": "ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ",
  "Report lookup": "ವರದಿ ಹುಡುಕಾಟ",
  "Current status": "ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ",
  "Awaiting update": "ನವೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ",
  "View resolution summary": "ಪರಿಹಾರದ ಸಾರಾಂಶ ನೋಡಿ",
  "This is a seeded or locally saved demo record. Status updates are illustrative and are not connected to a municipal backend.": "ಇದು ಮಾದರಿ ಅಥವಾ ಸ್ಥಳೀಯವಾಗಿ ಉಳಿಸಿದ ದಾಖಲೆ. ಸ್ಥಿತಿ ನವೀಕರಣಗಳು ಉದಾಹರಣೆಗಾಗಿ ಮಾತ್ರ; ನಗರಸಭೆಯ ವ್ಯವಸ್ಥೆಗೆ ಸಂಪರ್ಕಗೊಂಡಿಲ್ಲ.",
  "Community update": "ಸಮುದಾಯದ ನವೀಕರಣ",
  "Issue Resolved!": "ಸಮಸ್ಯೆ ಪರಿಹರಿಸಲಾಗಿದೆ!",
  "The reported issue has been fixed.": "ವರದಿ ಮಾಡಿದ ಸಮಸ್ಯೆಯನ್ನು ಸರಿಪಡಿಸಲಾಗಿದೆ.",
  "Resolution summary": "ಪರಿಹಾರದ ಸಾರಾಂಶ",
  "Report ID": "ವರದಿ ಐಡಿ",
  "Resolved on": "ಪರಿಹರಿಸಿದ ದಿನಾಂಕ",
  "Location": "ಸ್ಥಳ",
  "Track another issue": "ಮತ್ತೊಂದು ಸಮಸ್ಯೆಯ ಸ್ಥಿತಿ ತಿಳಿಯಿರಿ",
  "Browser storage is unavailable. Your current report will remain on this device until you close the tab.": "ಬ್ರೌಸರ್ ಸಂಗ್ರಹಣೆ ಲಭ್ಯವಿಲ್ಲ. ಟ್ಯಾಬ್ ಮುಚ್ಚುವವರೆಗೆ ನಿಮ್ಮ ಪ್ರಸ್ತುತ ವರದಿ ಈ ಸಾಧನದಲ್ಲೇ ಉಳಿಯುತ್ತದೆ.",
  "Storage is full or unavailable. This report is visible now but may not persist after closing the tab.": "ಸಂಗ್ರಹಣೆ ತುಂಬಿದೆ ಅಥವಾ ಲಭ್ಯವಿಲ್ಲ. ಈ ವರದಿ ಈಗ ಕಾಣುತ್ತದೆ, ಆದರೆ ಟ್ಯಾಬ್ ಮುಚ್ಚಿದ ನಂತರ ಉಳಿಯದಿರಬಹುದು.",
  "Add a short title and description so the local team knows what to look for.": "ಸ್ಥಳೀಯ ತಂಡಕ್ಕೆ ಸಮಸ್ಯೆ ತಿಳಿಯಲು ಚಿಕ್ಕ ಶೀರ್ಷಿಕೆ ಮತ್ತು ವಿವರಣೆ ಸೇರಿಸಿ.",
  "Choose an image file, such as JPG or PNG.": "JPG ಅಥವಾ PNG ನಂತಹ ಚಿತ್ರ ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ.",
  "This demo keeps photos under 1.3 MB so they fit in browser storage.": "ಬ್ರೌಸರ್ ಸಂಗ್ರಹಣೆಗೆ ಸರಿಹೊಂದಲು ಈ ಮಾದರಿಯಲ್ಲಿ ಫೋಟೋಗಳು 1.3 MB ಗಿಂತ ಕಡಿಮೆ ಇರಬೇಕು.",
  "Could not read this photo.": "ಈ ಫೋಟೋ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
  "Using your searched place name with the map pin. Drag the pin to refine the spot.": "ಹುಡುಕಿದ ಸ್ಥಳದ ಹೆಸರನ್ನು ನಕ್ಷೆಯ ಗುರುತಿನೊಂದಿಗೆ ಬಳಸಲಾಗುತ್ತಿದೆ. ನಿಖರ ಸ್ಥಳಕ್ಕೆ ಗುರುತನ್ನು ಎಳೆಯಿರಿ.",
  "Location access is unavailable here. Showing a Mangaluru demo location instead.": "ಇಲ್ಲಿ ಸ್ಥಳ ಪ್ರವೇಶ ಲಭ್ಯವಿಲ್ಲ. ಮಂಗಳೂರಿನ ಮಾದರಿ ಸ್ಥಳವನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ.",
  "Finding your location…": "ನಿಮ್ಮ ಸ್ಥಳ ಹುಡುಕಲಾಗುತ್ತಿದೆ…",
  "Location added to this demo report.": "ಈ ಮಾದರಿ ವರದಿಗೆ ಸ್ಥಳ ಸೇರಿಸಲಾಗಿದೆ.",
  "You are outside the demo area; showing a Mangaluru location instead.": "ನೀವು ಮಾದರಿ ಪ್ರದೇಶದ ಹೊರಗಿದ್ದೀರಿ; ಮಂಗಳೂರಿನ ಸ್ಥಳವನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ.",
  "We couldn't access your location. Showing a Mangaluru demo location instead.": "ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಪಡೆಯಲಾಗಲಿಲ್ಲ. ಮಂಗಳೂರಿನ ಮಾದರಿ ಸ್ಥಳವನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ.",
  "You have used today's 50-report demo quota. You can track your existing reports below.": "ಇಂದಿನ 50 ವರದಿಗಳ ಮಾದರಿ ಮಿತಿಯನ್ನು ಬಳಸಿದ್ದೀರಿ. ಕೆಳಗೆ ನಿಮ್ಮ ವರದಿಗಳ ಸ್ಥಿತಿ ತಿಳಿಯಬಹುದು.",
  "Today's demo report quota is used. Track an existing report or try again tomorrow.": "ಇಂದಿನ ಮಾದರಿ ವರದಿ ಮಿತಿ ಮುಗಿದಿದೆ. ಅಸ್ತಿತ್ವದಲ್ಲಿರುವ ವರದಿಯ ಸ್ಥಿತಿ ತಿಳಿಯಿರಿ ಅಥವಾ ನಾಳೆ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "We couldn't find that report ID. Check the number or choose a recent report below.": "ಆ ವರದಿ ಐಡಿ ಕಂಡುಬಂದಿಲ್ಲ. ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಅಥವಾ ಕೆಳಗಿನ ಇತ್ತೀಚಿನ ವರದಿಗಳಲ್ಲಿ ಆಯ್ಕೆಮಾಡಿ.",
  "Deep pothole near the city bus stop": "ನಗರ ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ಆಳವಾದ ಗುಂಡಿ",
  "Overflowing waste bin near the market": "ಮಾರುಕಟ್ಟೆ ಬಳಿ ತುಂಬಿ ಹರಿಯುತ್ತಿರುವ ಕಸದ ಬುಟ್ಟಿ",
  "Streetlights out by the college entrance": "ಕಾಲೇಜು ಪ್ರವೇಶದ್ವಾರದ ಬಳಿ ಬೀದಿ ದೀಪಗಳು ಆರಿವೆ",
  "Broken road surface near the junction": "ಜಂಕ್ಷನ್ ಬಳಿ ಒಡೆದ ರಸ್ತೆ ಮೇಲ್ಮೈ",
  "Storm drain backing up after rain": "ಮಳೆಯ ನಂತರ ಚರಂಡಿ ನೀರು ಹಿಂದಕ್ಕೆ ಹರಿಯುತ್ತಿದೆ",
  "Water main leak beside the market road": "ಮಾರುಕಟ್ಟೆ ರಸ್ತೆ ಪಕ್ಕದಲ್ಲಿ ಮುಖ್ಯ ನೀರಿನ ಪೈಪ್ ಸೋರಿಕೆ",
  "Roof leak at the ward health centre": "ವಾರ್ಡ್ ಆರೋಗ್ಯ ಕೇಂದ್ರದ ಮೇಲ್ಛಾವಣಿ ಸೋರಿಕೆ",
  "Drain overflowing after rain": "ಮಳೆಯ ನಂತರ ಚರಂಡಿ ತುಂಬಿ ಹರಿಯುತ್ತಿದೆ",
  "Pothole cluster on bus route": "ಬಸ್ ಮಾರ್ಗದಲ್ಲಿ ಗುಂಡಿಗಳ ಗುಂಪು",
  "Water main leaking by the market": "ಮಾರುಕಟ್ಟೆ ಬಳಿ ಮುಖ್ಯ ನೀರಿನ ಪೈಪ್ ಸೋರಿಕೆ",
  "Streetlights out near the underpass": "ಅಂಡರ್‌ಪಾಸ್ ಬಳಿ ಬೀದಿ ದೀಪಗಳು ಆರಿವೆ",
  "Roof leak at ward health centre": "ವಾರ್ಡ್ ಆರೋಗ್ಯ ಕೇಂದ್ರದ ಮೇಲ್ಛಾವಣಿ ಸೋರಿಕೆ",
  "Road edge washed out": "ರಸ್ತೆಯ ಅಂಚು ಕೊಚ್ಚಿಹೋಗಿದೆ",
  "Pinned location, Mangaluru": "ಗುರುತಿಸಿದ ಸ್ಥಳ, ಮಂಗಳೂರು",
  "Right to Information": "ಮಾಹಿತಿ ಹಕ್ಕು",
  "Ask the city for records on repairs, spending or response times. Replies are due within 30 days.": "ದುರಸ್ತಿ, ವೆಚ್ಚ ಅಥವಾ ಪ್ರತಿಕ್ರಿಯೆ ಸಮಯದ ದಾಖಲೆಗಳನ್ನು ನಗರದಿಂದ ಕೇಳಿ. 30 ದಿನಗಳಲ್ಲಿ ಉತ್ತರ ನೀಡಬೇಕು.",
  "File an RTI request": "RTI ಅರ್ಜಿ ಸಲ್ಲಿಸಿ",
  "Right to Information · RTI Act 2005": "ಮಾಹಿತಿ ಹಕ್ಕು · RTI ಕಾಯ್ದೆ 2005",
  "File an RTI Request": "RTI ಅರ್ಜಿ ಸಲ್ಲಿಸಿ",
  "Ask the city for records on repairs, spending or response times. The city must reply within 30 days.": "ದುರಸ್ತಿ, ವೆಚ್ಚ ಅಥವಾ ಪ್ರತಿಕ್ರಿಯೆ ಸಮಯದ ದಾಖಲೆಗಳನ್ನು ನಗರದಿಂದ ಕೇಳಿ. ನಗರವು 30 ದಿನಗಳಲ್ಲಿ ಉತ್ತರಿಸಬೇಕು.",
  "Request filed": "ಅರ್ಜಿ ಸಲ್ಲಿಕೆಯಾಗಿದೆ",
  "Reply due": "ಉತ್ತರದ ಕೊನೆಯ ದಿನಾಂಕ",
  "What information do you need?": "ನಿಮಗೆ ಯಾವ ಮಾಹಿತಿ ಬೇಕು?",
  "e.g. Repair spending and dates for storm drains in my ward this year": "ಉದಾ: ಈ ವರ್ಷ ನನ್ನ ವಾರ್ಡ್‌ನ ಮಳೆನೀರು ಚರಂಡಿ ದುರಸ್ತಿ ವೆಚ್ಚ ಮತ್ತು ದಿನಾಂಕಗಳು",
  "Ward / locality": "ವಾರ್ಡ್ / ಪ್ರದೇಶ",
  "All wards": "ಎಲ್ಲಾ ವಾರ್ಡ್‌ಗಳು",
  "Asset type": "ಸ್ವತ್ತಿನ ಪ್ರಕಾರ",
  "All types": "ಎಲ್ಲಾ ಪ್ರಕಾರಗಳು",
  "Roads": "ರಸ್ತೆಗಳು",
  "Street lighting": "ಬೀದಿ ದೀಪಗಳು",
  "Storm drains": "ಮಳೆನೀರು ಚರಂಡಿಗಳು",
  "Demo: no name, address or fee is collected. Only your question and the ward and type you pick are sent.": "ಮಾದರಿ: ಹೆಸರು, ವಿಳಾಸ ಅಥವಾ ಶುಲ್ಕ ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ. ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಮತ್ತು ಆಯ್ಕೆ ಮಾಡಿದ ವಾರ್ಡ್, ಪ್ರಕಾರ ಮಾತ್ರ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.",
  "Filing…": "ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ…",
  "File RTI request": "RTI ಅರ್ಜಿ ಸಲ್ಲಿಸಿ",
  "Your RTI requests": "ನಿಮ್ಮ RTI ಅರ್ಜಿಗಳು",
  "Reply ready": "ಉತ್ತರ ಸಿದ್ಧ",
  "Due": "ಕೊನೆಯ ದಿನಾಂಕ",
  "Status updates live from the RTI desk. Statutory reply window: 30 days.": "ಸ್ಥಿತಿ RTI ವಿಭಾಗದಿಂದ ಲೈವ್ ಆಗಿ ನವೀಕರಿಸುತ್ತದೆ. ಕಾನೂನುಬದ್ಧ ಉತ್ತರ ಅವಧಿ: 30 ದಿನಗಳು.",
  "Describe the information you need in at least 10 characters.": "ನಿಮಗೆ ಬೇಕಾದ ಮಾಹಿತಿಯನ್ನು ಕನಿಷ್ಠ 10 ಅಕ್ಷರಗಳಲ್ಲಿ ವಿವರಿಸಿ.",
  "You have filed 3 RTI requests today. Try again tomorrow.": "ಇಂದು ನೀವು 3 RTI ಅರ್ಜಿಗಳನ್ನು ಸಲ್ಲಿಸಿದ್ದೀರಿ. ನಾಳೆ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "No connection. RTI requests go to the live command centre, so try again when you are online.": "ಸಂಪರ್ಕವಿಲ್ಲ. RTI ಅರ್ಜಿಗಳು ಲೈವ್ ಕಮಾಂಡ್ ಕೇಂದ್ರಕ್ಕೆ ಹೋಗುತ್ತವೆ; ಆನ್‌ಲೈನ್ ಆದಾಗ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "Live reporter profile": "ಲೈವ್ ವರದಿಗಾರರ ಪ್ರೊಫೈಲ್",
  "Offline profile": "ಆಫ್‌ಲೈನ್ ಪ್ರೊಫೈಲ್",
  "Search a place": "ಸ್ಥಳವನ್ನು ಹುಡುಕಿ",
  "JPG or PNG · resized automatically": "JPG ಅಥವಾ PNG · ಗಾತ್ರ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹೊಂದಿಸಲಾಗುತ್ತದೆ",
  "Sending…": "ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…",
  "Reports you send are tracked live from the command centre.": "ನೀವು ಕಳುಹಿಸುವ ವರದಿಗಳನ್ನು ಕಮಾಂಡ್ ಕೇಂದ್ರದಿಂದ ಲೈವ್ ಆಗಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಲಾಗುತ್ತದೆ.",
  "Connected live to the MNG command centre.": "MNG ಕಮಾಂಡ್ ಕೇಂದ್ರಕ್ಕೆ ಲೈವ್ ಸಂಪರ್ಕವಿದೆ.",
  "Offline: reports are kept on this device.": "ಆಫ್‌ಲೈನ್: ವರದಿಗಳನ್ನು ಈ ಸಾಧನದಲ್ಲೇ ಇರಿಸಲಾಗಿದೆ.",
  "No account required.": "ಖಾತೆ ಅಗತ್ಯವಿಲ್ಲ.",
  "Updated by the command centre": "ಕಮಾಂಡ್ ಕೇಂದ್ರದಿಂದ ನವೀಕರಿಸಲಾಗಿದೆ",
  "Live status from the Mangaluru command centre; it updates as crews act.": "ಮಂಗಳೂರು ಕಮಾಂಡ್ ಕೇಂದ್ರದ ಲೈವ್ ಸ್ಥಿತಿ; ತಂಡಗಳು ಕ್ರಮ ಕೈಗೊಂಡಂತೆ ನವೀಕರಿಸುತ್ತದೆ.",
  "This is a seeded or locally saved demo record, not tracked by the command centre.": "ಇದು ಮಾದರಿ ಅಥವಾ ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಿದ ದಾಖಲೆ; ಕಮಾಂಡ್ ಕೇಂದ್ರ ಇದನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡುವುದಿಲ್ಲ.",
  "Sent live to the Mangaluru command centre.": "ಮಂಗಳೂರು ಕಮಾಂಡ್ ಕೇಂದ್ರಕ್ಕೆ ಲೈವ್ ಆಗಿ ಕಳುಹಿಸಲಾಗಿದೆ.",
};

function text(language: Language, english: string) {
  return language === "kn" ? KANNADA_COPY[english] ?? english : english;
}

function isCitizenReport(value: unknown): value is StoredCitizenReport {
  if (!value || typeof value !== "object") return false;
  const report = value as Record<string, unknown>;
  return typeof report.id === "string" &&
    (ISSUE_TYPES as readonly unknown[]).includes(report.type) &&
    typeof report.title === "string" && typeof report.description === "string" &&
    (typeof report.severity === "undefined" || (typeof report.severity === "number" && report.severity >= 1 && report.severity <= 5)) &&
    typeof report.locationName === "string" && typeof report.latitude === "number" &&
    typeof report.longitude === "number" &&
    ["reported", "verified", "in-progress", "resolved"].includes(String(report.status)) &&
    typeof report.reportedAt === "string";
}

function readPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read this photo."));
    reader.onerror = () => reject(new Error("Could not read this photo."));
    reader.readAsDataURL(file);
  });
}

function formatDate(date: string | undefined, language: Language) {
  if (!date) return text(language, "Pending");
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return text(language, "Pending");
  return parsed.toLocaleString(language === "kn" ? "kn-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
}

function istDayKey(value: string) {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function statusLabel(status: CitizenStatus, language: Language) {
  return text(language, { reported: "Reported", verified: "Verified", "in-progress": "In Progress", resolved: "Resolved" }[status]);
}

function nextReportId(reports: CitizenReport[]) {
  const year = new Date().getFullYear();
  const prefix = `MNG-${year}-`;
  const max = reports.reduce((highest, report) => {
    if (!report.id.startsWith(prefix)) return highest;
    const sequence = Number(report.id.slice(prefix.length));
    return Number.isFinite(sequence) ? Math.max(highest, sequence) : highest;
  }, 0);
  return `${prefix}${String(max + 1).padStart(5, "0")}`;
}

export function CitizenApp() {
  const [view, setView] = useState<View>("home");
  const [reports, setReports] = useState<CitizenReport[]>(MOCK_CITIZEN_REPORTS);
  const [ready, setReady] = useState(false);
  const [todayKey, setTodayKey] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [issueType, setIssueType] = useState<IssueType>("Pothole");
  const [severity, setSeverity] = useState(3);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string>();
  const [formError, setFormError] = useState("");
  const [photoMessage, setPhotoMessage] = useState("");
  const [point, setPoint] = useState<MapPoint>(DEFAULT_POINT);
  const [mapSearch, setMapSearch] = useState("");
  const [mapZoom, setMapZoom] = useState(1);
  const [locationMessage, setLocationMessage] = useState("");
  const [submittedReport, setSubmittedReport] = useState<CitizenReport | null>(null);
  const [trackingPick, setTrackingReport] = useState<CitizenReport | null>(null);
  const [trackId, setTrackId] = useState("MNG-2024-00123");
  const [trackError, setTrackError] = useState("");
  const [copied, setCopied] = useState(false);
  const [me, setMe] = useState<ReporterView | null>(null);
  const [sending, setSending] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState("");
  const { reports: live, link, ledger } = useReports();
  const [language, setLanguage] = useState<Language>("en");
  const languageInteracted = useRef(false);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // Each view starts at the top; without this a card tapped low on the home page opens the next view mid-scroll.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [view]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!languageInteracted.current) {
        try {
          setLanguage(window.localStorage.getItem("mng-citizen-language") === "kn" ? "kn" : "en");
        } catch { /* Keep English when browser storage is unavailable. */ }
      }
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const valid = parsed.filter(isCitizenReport);
            setReports(valid.length ? valid.map((report) => ({ ...report, severity: report.severity ?? 3 })) : MOCK_CITIZEN_REPORTS);
          }
        }
      } catch {
        setStorageWarning("Browser storage is unavailable. Your current report will remain on this device until you close the tab.");
      } finally {
        setTodayKey(istDayKey(new Date().toISOString()));
        setReady(true);
      }
    }, 0);
    fetch(`/api/reporter?id=${getDeviceId()}`)
      .then((r) => r.json())
      .then((v: ReporterView) => v.quota && setMe(v))
      .catch(() => {});
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
    } catch {
      window.setTimeout(() => setStorageWarning("Storage is full or unavailable. This report is visible now but may not persist after closing the tab."), 0);
    }
  }, [ready, reports]);

  // Reports sent from this browser follow the command centre's live status; any server ID can be tracked.
  const liveById = useMemo(() => new Map(live.map((r) => [r.id.toLowerCase(), r])), [live]);
  const shown = useMemo(() => reports.map((r) => {
    const s = liveById.get(r.id.toLowerCase());
    return s ? { ...r, status: citizenStatus(s.status) } : r;
  }), [reports, liveById]);
  const lookup = (id: string): CitizenReport | null => {
    const key = id.trim().toLowerCase();
    const s = liveById.get(key);
    return shown.find((r) => r.id.toLowerCase() === key) ?? (s ? fromServer(s) : null);
  };
  const trackingReport = trackingPick ? lookup(trackingPick.id) ?? trackingPick : null;
  const trackingLive = trackingReport ? liveById.has(trackingReport.id.toLowerCase()) : false;
  const recentReports = useMemo(() => [...shown].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt)), [shown]);
  const reportsToday = todayKey ? reports.filter((report) => istDayKey(report.reportedAt) === todayKey).length : 0;
  const quotaCap = me?.quota.cap ?? DAILY_QUOTA;
  const quotaRemaining = me ? me.quota.remaining : Math.max(0, DAILY_QUOTA - reportsToday);
  const filteredPlaces = useMemo(() => {
    const query = mapSearch.trim().toLowerCase();
    return query ? PLACES.filter((place) => place.name.toLowerCase().includes(query)) : [];
  }, [mapSearch]);

  function beginReport(type: IssueType = "Pothole") {
    setIssueType(type);
    setSeverity(3);
    setTitle("");
    setDescription("");
    setPhotoDataUrl(undefined);
    setFormError("");
    setPhotoMessage("");
    setPoint(DEFAULT_POINT);
    setMapSearch("");
    setLocationMessage("");
    setView("report");
  }

  function openTracking(id?: string) {
    const value = id ?? submittedReport?.id ?? "MNG-2024-00123";
    setTrackId(value);
    setTrackError("");
    setTrackingReport(lookup(value));
    setView("track");
  }

  function handleReportContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !description.trim()) {
      setFormError("Add a short title and description so the local team knows what to look for.");
      return;
    }
    setFormError("");
    setView("location");
  }

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoMessage("");
    if (!file.type.startsWith("image/")) {
      setPhotoMessage("Choose an image file, such as JPG or PNG.");
      event.target.value = "";
      return;
    }
    try {
      // Downscale so the photo fits the reports API and browser storage.
      let url = await thumbnail(file, 640);
      if (url.length > PHOTO_MAX_BYTES) url = await thumbnail(file, 320);
      setPhotoDataUrl(url.length <= PHOTO_MAX_BYTES ? url : await readPhoto(file));
    } catch (error) {
      setPhotoMessage(error instanceof Error ? error.message : "Could not read this photo.");
    }
  }

  function selectPlace(place: MapPoint) {
    setPoint(place);
    setMapSearch(place.name);
    setLocationMessage("");
  }

  function submitMapSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = mapSearch.trim();
    if (!query) return;
    const match = PLACES.find((place) => place.name.toLowerCase() === query.toLowerCase()) ??
      PLACES.find((place) => place.name.toLowerCase().includes(query.toLowerCase()));
    if (match) selectPlace(match);
    else {
      setPoint({ ...point, name: query });
      setLocationMessage("Using your searched place name with the map pin. Drag the pin to refine the spot.");
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setPoint(DEFAULT_POINT);
      setMapSearch(DEFAULT_POINT.name);
      setLocationMessage("Location access is unavailable here. Showing a Mangaluru demo location instead.");
      return;
    }
    setLocationMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const lat = coords.latitude;
        const lng = coords.longitude;
        const isNearMangaluru = lat >= 12.5 && lat <= 13.3 && lng >= 74.4 && lng <= 75.3;
        const x = Math.max(8, Math.min(92, 50 + (lng - 74.85) * 130));
        const y = Math.max(12, Math.min(88, 46 - (lat - 12.9) * 150));
        const next = isNearMangaluru
          ? { x, y, name: `Current location (${lat.toFixed(4)}, ${lng.toFixed(4)})`, latitude: lat, longitude: lng }
          : { ...DEFAULT_POINT, name: DEFAULT_POINT.name };
        setPoint(next);
        setMapSearch(next.name);
        setLocationMessage(isNearMangaluru ? "Location added to this demo report." : "You are outside the demo area; showing a Mangaluru location instead.");
      },
      () => {
        setPoint(DEFAULT_POINT);
        setMapSearch(DEFAULT_POINT.name);
        setLocationMessage("We couldn't access your location. Showing a Mangaluru demo location instead.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  }

  /** Send to the command centre; keep a local copy either way so the citizen can track it. */
  async function deliver(draft: CitizenReport, fail: (message: string) => void) {
    setSending(true);
    let report = draft;
    let note: string;
    const evidence = toEvidence(draft, getDeviceId(), Date.now());
    if (!evidence) note = "Saved on this device. Garbage collection is handled by the waste desk, not the infrastructure command centre.";
    else {
      try {
        const res = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(evidence) });
        const data = (await res.json()) as Partial<IntakeResult> & { error?: string; resetAt?: number };
        if (data.reporter) setMe(data.reporter);
        if (data.kind === "quota") {
          const at = data.resetAt ? new Date(data.resetAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "tomorrow";
          fail(`Daily limit reached (${data.reporter?.quota.cap ?? quotaCap}/${data.reporter?.quota.cap ?? quotaCap}). Next slot at ${at} IST. Ask a neighbour to report it instead.`);
          setSending(false);
          return;
        }
        if (data.kind && "report" in data && data.report) {
          report = { ...draft, id: data.report.id, status: citizenStatus(data.report.status) };
          note = data.kind === "corroborated"
            ? `This matches an open issue, so your report was added to ${data.report.id} as corroboration.`
            : data.kind === "self-repeat"
              ? `You already reported this as ${data.report.id}. It was not counted again.`
              : "Sent live to the Mangaluru command centre.";
        } else note = `Saved on this device only: ${data.error ?? "the server rejected the report"}.`;
      } catch {
        note = "No connection, so this report is saved on this device only. Try again when you are online.";
      }
    }
    setReports((items) => [report, ...items.filter((item) => item.id !== report.id)]);
    setSubmittedReport(report);
    setDeliveryNote(note);
    setCopied(false);
    setView("confirmation");
    setSending(false);
  }

  function submitReport() {
    if (quotaRemaining <= 0) {
      setFormError("You have used today's report quota. You can track your existing reports below.");
      setView("report");
      return;
    }
    const createdAt = new Date().toISOString();
    const report: CitizenReport = {
      id: nextReportId(reports),
      type: issueType,
      title: title.trim(),
      description: description.trim(),
      severity,
      locationName: point.name,
      latitude: point.latitude,
      longitude: point.longitude,
      ...(photoDataUrl ? { photoDataUrl } : {}),
      status: "reported",
      reportedAt: createdAt,
    };
    void deliver(report, (message) => {
      setFormError(message);
      setView("report");
    });
  }

  function trackReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = lookup(trackId);
    setTrackingReport(found ?? null);
    setTrackError(found ? "" : "We couldn't find that report ID. Check the number or choose a recent report below.");
  }

  async function copyReportId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const visibleStep = view === "report" ? 1 : view === "location" ? 2 : view === "review" ? 3 : 0;
  function changeLanguage(next: Language) {
    languageInteracted.current = true;
    setLanguage(next);
    try { window.localStorage.setItem("mng-citizen-language", next); } catch { /* Language still changes for this visit. */ }
  }

  return (
    <div lang={language} className="min-h-dvh overflow-x-hidden bg-[#f5f7fb] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <button type="button" onClick={() => setView("home")} className="flex items-center gap-3 text-left" aria-label={text(language, "MNG Infra home")}>
            <span className="grid size-10 place-items-center rounded-xl bg-blue-700 text-white shadow-sm shadow-blue-900/20"><Building2 className="size-5" /></span>
            <span className="hidden leading-tight sm:block">
              <span className="block text-[15px] font-extrabold tracking-tight sm:text-[17px]">MNG<span className="text-blue-700">{"//"}</span>INFRA</span>
              <span className="hidden text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 sm:block">{text(language, "Mangaluru Civic Connect")}</span>
            </span>
          </button>
          <nav className="flex items-center gap-1 sm:gap-3" aria-label={text(language, "Main navigation")}>
            <div role="group" aria-label={text(language, "Language")} className="flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button type="button" onClick={() => changeLanguage("en")} aria-pressed={language === "en"} aria-label={text(language, "View this page in English")} className={`rounded-[10px] px-2 py-1.5 text-[11px] font-bold transition sm:px-2.5 sm:text-xs ${language === "en" ? "bg-white text-blue-800 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}><span className="sm:hidden">EN</span><span className="hidden sm:inline">English</span></button>
              <button type="button" onClick={() => changeLanguage("kn")} aria-pressed={language === "kn"} aria-label={text(language, "View this page in Kannada")} className={`rounded-[10px] px-2 py-1.5 text-[11px] font-bold transition sm:px-2.5 sm:text-xs ${language === "kn" ? "bg-white text-blue-800 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>ಕನ್ನಡ</button>
            </div>
            <button type="button" onClick={() => openTracking()} className="rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-blue-700 sm:px-4 sm:text-sm"><span className="sm:hidden">{text(language, "Track")}</span><span className="hidden sm:inline">{text(language, "Track Issue")}</span></button>
            <button type="button" onClick={() => beginReport()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3 py-2.5 text-xs font-semibold text-white shadow-sm shadow-blue-800/20 transition hover:bg-blue-800 sm:gap-2 sm:px-4 sm:text-sm"><span className="sm:hidden">{text(language, "Report")}</span><span className="hidden sm:inline">{text(language, "Report an Issue")}</span><ArrowRight className="size-4" /></button>
          </nav>
        </div>
      </header>

      {storageWarning && <div role="status" className="mx-auto mt-3 max-w-7xl px-4 text-xs text-amber-800 sm:px-6 lg:px-8"><span className="rounded-lg bg-amber-50 px-3 py-2">{text(language, storageWarning)}</span></div>}

      <main className="mx-auto max-w-7xl px-3 pb-12 pt-5 sm:px-6 sm:pb-16 sm:pt-10 lg:px-8">
        <div key={view} className="animate-in fade-in slide-in-from-bottom-2 duration-300 ease-out motion-reduce:animate-none">
        {view === "home" && (
          <HomeView quotaRemaining={quotaRemaining} quotaCap={quotaCap} me={me} language={language} onReport={beginReport} onTrack={openTracking} onRti={() => setView("rti")} />
        )}

        {(view === "report" || view === "location" || view === "review") && (
          <section className="mx-auto max-w-3xl">
            <BackButton language={language} onClick={() => setView(view === "report" ? "home" : view === "location" ? "report" : "location")} />
            <StepProgress step={visibleStep} language={language} />
            {view === "report" && (
              <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
                <div className="mb-7">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{text(language, "Step 1 of 3 · Tell us what happened")}</p>
                  <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[34px]">{text(language, "Report a New Issue")}</h1>
                  <p className="mt-2 text-sm leading-6 text-slate-500">{text(language, "A few details help the right civic team understand and verify the problem.")}</p>
                </div>
                <QuotaTrustBar remaining={quotaRemaining} cap={quotaCap} me={me} language={language} />
                <form onSubmit={handleReportContinue} className="space-y-6">
                  <fieldset>
                    <legend className="mb-3 text-sm font-bold">{text(language, "Issue type")}</legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                      {ISSUE_TYPES.map((type) => {
                        const meta = ISSUE_META[type];
                        const active = issueType === type;
                        return <button type="button" key={type} onClick={() => setIssueType(type)} aria-pressed={active} className={`rounded-2xl border p-3 text-left transition sm:p-4 ${active ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100" : "border-slate-200 bg-white hover:border-blue-200 hover:bg-slate-50"}`}>
                          <span className={`grid size-9 place-items-center rounded-xl ${active ? "bg-blue-700 text-white" : `${meta.soft} ${meta.tone}`}`}><meta.Icon className="size-[18px]" /></span>
                          <span className="mt-3 block text-xs font-bold sm:text-sm">{text(language, meta.label)}</span>
                        </button>;
                      })}
                    </div>
                  </fieldset>
                  <label className="block">
                    <span className="mb-2 block text-sm font-bold">{text(language, "Mangaluru ward / locality")}</span>
                    <select value={point.name} onChange={(event) => { const place = PLACES.find((candidate) => candidate.name === event.target.value); if (place) setPoint(place); }} className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100">
                      {PLACES.map((place) => <option key={place.name} value={place.name}>{place.name}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm font-bold">{text(language, "Title")}</span>
                    <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={90} placeholder={text(language, "e.g. Big pothole near bus stop")} className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                  </label>
                  <fieldset>
                    <legend className="mb-2 text-sm font-bold">{text(language, "Severity")} <span className="ml-1 font-normal text-slate-400">{severity}/5 · {text(language, SEVERITY_NAMES[severity])}</span></legend>
                    <div className="grid grid-cols-5 gap-2">{[1, 2, 3, 4, 5].map((level) => <button key={level} type="button" onClick={() => setSeverity(level)} aria-pressed={severity === level} className={`h-11 rounded-lg border text-sm font-semibold transition ${severity === level ? "border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-100" : "border-slate-200 bg-white text-slate-600 hover:border-blue-200"}`}>{level}<span className="sr-only"> — {text(language, SEVERITY_NAMES[level])}</span></button>)}</div>
                  </fieldset>
                  <label className="block">
                    <span className="mb-2 block text-sm font-bold">{text(language, "Field notes")}</span>
                    <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={280} rows={4} placeholder={text(language, "What is damaged? Since when? Is traffic or hospital access affected?")} className="w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                    <span className="mt-1 block text-right text-xs text-slate-400">{description.length}/280</span>
                  </label>
                  <div>
                    <span className="mb-2 block text-sm font-bold">{text(language, "Photo evidence")} <span className="font-normal text-slate-400">{text(language, "(optional)")}</span></span>
                    <label className="flex min-h-28 cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 transition hover:border-blue-400 hover:bg-blue-50/50">
                      {photoDataUrl ? <Image src={photoDataUrl} alt={text(language, "Selected issue preview")} width={80} height={80} unoptimized className="size-20 rounded-xl object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white text-blue-700 shadow-sm"><Camera className="size-5" /></span>}
                      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{text(language, photoDataUrl ? "Photo added" : "Take / upload photo")}</span><span className="mt-1 block text-xs text-slate-500">{text(language, "JPG or PNG · resized automatically")}</span>{photoMessage && <span role="alert" className="mt-1 block text-xs font-medium text-rose-600">{text(language, photoMessage)}</span>}</span>
                      <Upload className="size-4 text-slate-400" />
                      <input type="file" accept="image/*" capture="environment" onChange={(event) => void handlePhoto(event)} className="sr-only" />
                    </label>
                    {photoDataUrl && <button type="button" onClick={() => setPhotoDataUrl(undefined)} className="mt-2 text-xs font-semibold text-blue-700 hover:underline">{text(language, "Remove photo")}</button>}
                  </div>
                  {formError && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{text(language, formError)}</p>}
                  <div className="flex justify-end border-t border-slate-100 pt-5">
                    <PrimaryButton type="submit">{text(language, "Continue")} <ArrowRight className="size-4" /></PrimaryButton>
                  </div>
                </form>
              </div>
            )}

            {view === "location" && (
              <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
                <div className="mb-6">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{text(language, "Step 2 of 3 · Pin the place")}</p>
                  <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[34px]">{text(language, "Select Location")}</h1>
                  <p className="mt-2 text-sm leading-6 text-slate-500">{text(language, "Search for a landmark, choose a suggested place, or drag the pin to the issue.")}</p>
                </div>
                <form onSubmit={submitMapSearch} className="relative mb-3 flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <input value={mapSearch} onChange={(event) => setMapSearch(event.target.value)} placeholder={text(language, "Search a place")} className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                    {filteredPlaces.length > 0 && <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl">{filteredPlaces.map((place) => <button key={place.name} type="button" onClick={() => selectPlace(place)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-blue-50"><MapPin className="size-4 shrink-0 text-blue-700" /><span>{place.name}</span></button>)}</div>}
                  </div>
                  <button type="submit" className="rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700">{text(language, "Search")}</button>
                </form>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <button type="button" onClick={useMyLocation} className="inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg py-1 text-sm font-semibold text-blue-700 hover:text-blue-900"><Navigation className="size-4" /> {text(language, "Use my location")}</button>
                  <span className="hidden text-xs text-slate-400 sm:inline">{text(language, "Zoom and recenter with map controls")}</span>
                </div>
                {locationMessage && <p role="status" className="mb-3 text-xs text-slate-500">{text(language, locationMessage)}</p>}
                <CityMap language={language} point={point} onPointChange={setPoint} onLocate={useMyLocation} zoom={mapZoom} onZoomChange={setMapZoom} onReset={() => { setPoint(DEFAULT_POINT); setMapSearch(DEFAULT_POINT.name); setMapZoom(1); }} />
                <div className="mt-4 flex flex-wrap gap-2">
                  {PLACES.filter((place) => place.name.includes("Moodbidri") || place.name.includes("Alva's") || place.name.includes("Hampankatta") || place.name.includes("Surathkal")).map((place) => <button type="button" key={place.name} onClick={() => selectPlace(place)} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700">{place.name.split(",")[0]}</button>)}
                </div>
                <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-blue-700"><MapPinned className="size-5" /></span><span className="min-w-0"><span className="block text-[11px] font-bold uppercase tracking-wider text-blue-700">{text(language, "Selected location")}</span><span className="mt-1 block text-sm font-semibold text-slate-800">{text(language, point.name)}</span><span className="mt-0.5 block text-xs text-slate-500">{point.latitude.toFixed(4)}, {point.longitude.toFixed(4)}</span></span></div>
                  <PrimaryButton type="button" onClick={() => setView("review")}>{text(language, "Confirm Location")} <ArrowRight className="size-4" /></PrimaryButton>
                </div>
              </div>
            )}

            {view === "review" && (
              <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
                <div className="mb-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{text(language, "Step 3 of 3 · Check before sending")}</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[34px]">{text(language, "Review & Submit")}</h1><p className="mt-2 text-sm text-slate-500">{text(language, "Make sure the details and pinned location look right.")}</p></div>
                <div className="overflow-hidden rounded-2xl border border-slate-200">
                  <div className="grid min-h-44 place-items-center bg-slate-100 sm:min-h-56">
                    {photoDataUrl ? <Image src={photoDataUrl} alt={text(language, "Issue evidence")} width={900} height={500} unoptimized className="h-56 w-full object-cover" /> : <div className="flex flex-col items-center text-slate-400"><span className="grid size-12 place-items-center rounded-2xl bg-white"><Camera className="size-5" /></span><span className="mt-2 text-xs font-medium">{text(language, "No photo attached")}</span></div>}
                  </div>
                  <div className="space-y-4 p-4 sm:p-6">
                    <div className="flex items-start justify-between gap-4"><div><span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700"><IssueIcon type={issueType} />{text(language, ISSUE_META[issueType].label)} · S{severity}</span><h2 className="mt-3 text-xl font-bold">{title}</h2></div><button type="button" onClick={() => setView("report")} className="text-sm font-semibold text-blue-700 hover:underline">{text(language, "Edit")}</button></div>
                    <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">{description}</p>
                    <div className="flex items-start gap-2 border-t border-slate-100 pt-4 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-blue-700" /><span><span className="block font-semibold">{text(language, point.name)}</span><span className="mt-0.5 block text-xs text-slate-500">{point.latitude.toFixed(4)}, {point.longitude.toFixed(4)}</span></span><button type="button" onClick={() => setView("location")} className="ml-auto text-sm font-semibold text-blue-700 hover:underline">{text(language, "Edit")}</button></div>
                  </div>
                </div>
                <div className="mt-5 flex flex-col-reverse justify-between gap-3 sm:flex-row"><button type="button" onClick={() => setView("location")} className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100">{text(language, "Back to location")}</button><PrimaryButton type="button" onClick={submitReport} disabled={sending}>{text(language, sending ? "Sending…" : "Submit Report")} <ArrowRight className="size-4" /></PrimaryButton></div>
              </div>
            )}
          </section>
        )}

        {view === "confirmation" && submittedReport && <ConfirmationView language={language} report={submittedReport} note={deliveryNote} copied={copied} onCopy={() => void copyReportId(submittedReport.id)} onTrack={() => openTracking(submittedReport.id)} onHome={() => setView("home")} />}

        {view === "track" && (
          <section className="mx-auto max-w-3xl">
            <BackButton language={language} onClick={() => setView("home")} />
            <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{text(language, "MNG//INFRA · Report lookup")}</p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight">{text(language, "Track Issue")}</h1>
              <p className="mt-2 text-sm text-slate-500">{text(language, "Enter your report ID to see the latest demo status and activity timeline.")}</p>
              <form onSubmit={trackReport} className="mt-6 flex flex-col gap-2 sm:flex-row">
                <label className="relative min-w-0 flex-1"><span className="sr-only">{text(language, "Enter Report ID")}</span><Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><input value={trackId} onChange={(event) => setTrackId(event.target.value)} placeholder="MNG-2024-00123" className="h-12 w-full rounded-xl border border-slate-200 pl-10 pr-4 text-sm font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" /></label>
                <PrimaryButton type="submit">{text(language, "Track")} <ArrowRight className="size-4" /></PrimaryButton>
              </form>
              <div className="mt-4"><p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">{text(language, "Recent reports")}</p><div className="flex flex-wrap gap-2">{recentReports.slice(0, 5).map((report) => <button type="button" key={report.id} onClick={() => { setTrackId(report.id); setTrackingReport(report); setTrackError(""); }} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${trackingReport?.id === report.id ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:border-blue-200 hover:text-blue-700"}`}>{report.id}</button>)}</div></div>
              {trackError && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{text(language, trackError)}</p>}
              {trackingReport ? <TrackingCard language={language} report={trackingReport} live={trackingLive} onResolved={() => setView("resolved")} /> : <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center"><span className="mx-auto grid size-11 place-items-center rounded-xl bg-white text-slate-400"><Search className="size-5" /></span><p className="mt-3 text-sm font-semibold text-slate-700">{text(language, "Choose a report or enter an ID")}</p><p className="mt-1 text-xs text-slate-500">{text(language, "Reports you send are tracked live from the command centre.")}</p></div>}
            </div>
          </section>
        )}

        {view === "rti" && <RtiView language={language} ledger={ledger} onBack={() => setView("home")} />}

        {view === "resolved" && trackingReport && <ResolvedView language={language} report={trackingReport} onHome={() => setView("home")} onTrack={() => openTracking(trackingReport.id)} />}
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"><span className="font-semibold text-slate-700">MNG<span className="text-blue-700">{"//"}</span>INFRA <span className="font-normal text-slate-400">· {text(language, "Citizen portal demo")}</span></span><span>{text(language, link === "live" ? "Connected live to the MNG command centre." : "Offline: reports are kept on this device.")} {text(language, "No account required.")}</span></div>
      </footer>
    </div>
  );
}

function HomeView({ quotaRemaining, quotaCap, me, language, onReport, onTrack, onRti }: { quotaRemaining: number; quotaCap: number; me: ReporterView | null; language: Language; onReport: (type?: IssueType) => void; onTrack: (id?: string) => void; onRti: () => void }) {
  const issueTypes: IssueType[] = [...ISSUE_TYPES];
  const kn = language === "kn";
  return <>
    <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#102e65] via-[#16468b] to-[#2765c4] px-5 py-8 text-white shadow-[0_22px_70px_-35px_rgba(29,78,216,0.65)] sm:rounded-[30px] sm:px-10 sm:py-14 lg:px-14 lg:py-[72px]">
      <div className="relative z-10 grid items-center gap-10 lg:grid-cols-[1.12fr_0.88fr]">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-blue-100"><span className="size-1.5 rounded-full bg-emerald-300" />{text(language, "Mangaluru · Dakshina Kannada")}</span>
          <h1 className="mt-5 text-[34px] font-extrabold leading-[1.08] tracking-tight sm:mt-6 sm:text-[54px]">{kn ? "ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳನ್ನು ವರದಿ ಮಾಡಿ." : "Report Civic Issues."}<br /><span className="text-blue-200">{kn ? "ನಮ್ಮ ನಗರವನ್ನು ಉತ್ತಮಗೊಳಿಸಿ." : "Make Our City Better."}</span></h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-blue-100 sm:mt-5 sm:text-lg sm:leading-7">{kn ? "ಗುಂಡಿ, ಕಸ ಅಥವಾ ಬೀದಿ ದೀಪದ ಸಮಸ್ಯೆಗಳನ್ನು ವರದಿ ಮಾಡಿ ಮತ್ತು ಸ್ಥಿತಿಯನ್ನು ತಕ್ಷಣ ತಿಳಿಯಿರಿ." : "Report problems like potholes, garbage, or streetlights and track their status in real-time."}</p>
          <div className="mt-6 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:gap-3"><button type="button" onClick={() => onReport()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-blue-800 shadow-sm transition hover:bg-blue-50">{text(language, "Report an Issue")} <ArrowRight className="size-4" /></button><button type="button" onClick={() => onTrack()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 text-sm font-semibold text-white transition hover:bg-white/15"><Search className="size-4" /> {text(language, "Track a Report")}</button></div>
          <div className="mt-8 flex items-center gap-3 text-xs text-blue-100"><ShieldCheck className="size-4" /><span>{kn ? "ಖಾತೆ ಅಗತ್ಯವಿಲ್ಲ · ವರದಿಗಳು ನಗರ ಕಮಾಂಡ್ ಕೇಂದ್ರಕ್ಕೆ ಲೈವ್ ಆಗಿ ತಲುಪುತ್ತವೆ" : "No account needed · Reports go live to the city command centre"}</span></div>
        </div>
        <div className="hidden lg:block"><HeroMapPreview language={language} /></div>
      </div>
      <span aria-hidden="true" className="absolute -right-32 -top-48 size-[500px] rounded-full border border-white/[0.07]" /><span aria-hidden="true" className="absolute -right-8 -top-24 size-[340px] rounded-full border border-white/[0.07]" />
    </section>

    <section className="mt-4 sm:mt-5"><QuotaTrustBar remaining={quotaRemaining} cap={quotaCap} me={me} language={language} /></section>

    <section className="mt-9 sm:mt-14">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{text(language, "Start with a category")}</p><h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-[28px]">{text(language, "What needs attention?")}</h2></div><p className="text-sm text-slate-500">{text(language, "Choose an issue type to get started")}</p></div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:grid-cols-3 sm:gap-4">{issueTypes.map((type) => { const meta = ISSUE_META[type]; return <button type="button" key={type} onClick={() => onReport(type)} className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md sm:gap-4 sm:p-5"><span className={`grid size-10 shrink-0 place-items-center rounded-xl sm:size-12 sm:rounded-2xl ${meta.soft} ${meta.tone}`}><meta.Icon className="size-5" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-bold leading-tight sm:text-base">{text(language, meta.plural)}</span><span className="mt-1 hidden text-xs text-slate-500 sm:block">{text(language, meta.description)}</span></span><ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-blue-700" /></button>; })}</div>
    </section>

    <section className="mt-12 grid gap-4 sm:grid-cols-2">
      <div className="rounded-3xl border border-blue-100 bg-blue-50/70 p-5 sm:p-6"><span className="grid size-10 place-items-center rounded-xl bg-white text-blue-700"><ClipboardCheck className="size-5" /></span><h3 className="mt-4 text-lg font-bold">{text(language, "A simple way to be heard")}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{text(language, "Add a few details, pin the place, then use your report ID to check the demo status whenever you like.")}</p><button type="button" onClick={() => onTrack()} className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline">{text(language, "Track an issue")} <ArrowRight className="size-4" /></button></div>
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6"><span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-700"><FileText className="size-5" /></span><h3 className="mt-4 text-lg font-bold">{text(language, "Right to Information")}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{text(language, "Ask the city for records on repairs, spending or response times. Replies are due within 30 days.")}</p><button type="button" onClick={onRti} className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline">{text(language, "File an RTI request")} <ArrowRight className="size-4" /></button></div>
    </section>
  </>;
}

function QuotaTrustBar({ remaining, cap, me, language }: { remaining: number; cap: number; me: ReporterView | null; language: Language }) {
  const used = cap - remaining;
  return <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="p-3.5 sm:p-4"><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">{text(language, "Daily quota")}</p><p className="mt-1 text-sm font-extrabold text-slate-800 sm:text-base">{remaining}/{cap} <span className="text-xs font-medium text-slate-500">{text(language, "left today")}</span></p><div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-blue-600" style={{ width: `${Math.min(100, (used / cap) * 100)}%` }} /></div></div>
    <div className="p-3.5 sm:p-4"><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">{text(language, "Reporter trust")}</p><p className="mt-1 text-sm font-extrabold text-slate-800 sm:text-base">{text(language, me?.trustLabel ?? "Standard")} <span className="font-mono text-xs font-semibold text-slate-500">· {(me?.trust ?? 1).toFixed(2)}×</span></p><p className="mt-1 text-[10px] text-slate-400">{text(language, me ? "Live reporter profile" : "Offline profile")}</p></div>
  </div>;
}

function HeroMapPreview({ language }: { language: Language }) {
  return <div aria-label={text(language, "Illustration of civic reports on a Mangaluru map")} className="relative mx-auto h-[260px] w-full max-w-[450px] overflow-hidden rounded-[28px] border border-white/15 bg-[#e5ede8] shadow-2xl shadow-blue-950/25 sm:h-[300px]">
    <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_17%_21%,#d5e5cf_0_17%,transparent_17.5%),radial-gradient(ellipse_at_80%_78%,#d2e4d2_0_19%,transparent_19.5%),linear-gradient(140deg,#eff4ea,#e2ece5)]" />
    <svg aria-hidden="true" viewBox="0 0 460 280" className="absolute inset-0 size-full" preserveAspectRatio="none"><path d="M-20 50 C 100 76 120 22 220 60 S350 92 490 35 M-20 130 C 100 98 180 158 270 125 S390 106 490 158 M-20 225 C 90 190 155 252 255 220 S390 218 490 250 M108 -20 C 128 80 90 140 150 190 S170 250 140 310 M310 -10 C 280 70 350 120 320 190 S300 250 355 310" fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" /><path d="M377 -10 C 340 60 400 118 364 180 S335 250 390 300" fill="none" stroke="#a6d2dc" strokeWidth="20" /></svg>
    <div className="absolute left-[22%] top-[37%] grid size-10 place-items-center rounded-full rounded-bl-sm bg-blue-700 text-white shadow-lg ring-4 ring-white"><MapPin className="size-5" /></div><div className="absolute left-[60%] top-[66%] grid size-9 place-items-center rounded-full bg-white text-blue-700 shadow-lg ring-4 ring-white"><Lightbulb className="size-4" /></div>
    <div className="absolute left-4 top-4 rounded-xl bg-white/95 px-3 py-2 shadow-sm"><span className="block text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">{text(language, "Community map")}</span><span className="mt-0.5 block text-xs font-bold text-slate-800">{text(language, "Mangaluru · 16° north")}</span></div>
    <div className="absolute bottom-4 left-4 right-4 flex items-center gap-2 rounded-xl bg-white/95 px-3 py-2.5 shadow-sm"><span className="grid size-7 place-items-center rounded-lg bg-blue-50 text-blue-700"><MapPinned className="size-4" /></span><span className="text-xs font-semibold text-slate-700">{text(language, "Every report starts with a place")}</span></div>
  </div>;
}

function StepProgress({ step, language }: { step: number; language: Language }) {
  const labels = ["Issue details", "Pin location", "Review"];
  return <div className="mt-4 grid grid-cols-3 gap-2">{labels.map((label, index) => { const number = index + 1; const active = number === step; const done = number < step; return <div key={label}><div className={`h-1 rounded-full ${number <= step ? "bg-blue-700" : "bg-slate-200"}`} /><span className={`mt-2 block text-[10px] font-semibold sm:text-xs ${active || done ? "text-blue-800" : "text-slate-400"}`}>{done ? "✓ " : `${number}. `}{text(language, label)}</span></div>; })}</div>;
}

function BackButton({ onClick, language }: { onClick: () => void; language: Language }) {
  return <button type="button" onClick={onClick} className="inline-flex items-center gap-2 rounded-lg py-2 text-sm font-semibold text-slate-500 transition hover:text-blue-700"><ArrowLeft className="size-4" /> {text(language, "Back")}</button>;
}

function PrimaryButton({ children, onClick, type = "button", disabled = false }: { children: ReactNode; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean }) {
  return <button type={type} disabled={disabled} onClick={onClick} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white shadow-sm shadow-blue-900/15 transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{children}</button>;
}

function IssueIcon({ type }: { type: IssueType }) {
  const Icon = ISSUE_META[type].Icon;
  return <Icon className="size-4" />;
}

function StatusPill({ status, language }: { status: CitizenStatus; language: Language }) {
  const style = status === "resolved" ? "bg-emerald-50 text-emerald-700" : status === "in-progress" ? "bg-blue-50 text-blue-700" : status === "verified" ? "bg-violet-50 text-violet-700" : "bg-amber-50 text-amber-700";
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold sm:text-xs ${style}`}>{statusLabel(status, language)}</span>;
}

function ConfirmationView({ language, report, note, copied, onCopy, onTrack, onHome }: { language: Language; report: CitizenReport; note: string; copied: boolean; onCopy: () => void; onTrack: () => void; onHome: () => void }) {
  return <section className="mx-auto max-w-2xl py-8 text-center sm:py-14">
    <span className="mx-auto grid size-[68px] place-items-center rounded-full bg-emerald-100 text-emerald-700 ring-8 ring-emerald-50"><Check className="size-8" strokeWidth={3} /></span>
    <p className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">{text(language, "Thank you for helping our city")}</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{text(language, "Report Submitted!")}</h1><p className="mt-3 text-sm leading-6 text-slate-500">{text(language, note || "Your issue has been reported successfully.")}</p>
    <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{text(language, "Your report ID")}</p><div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-4"><span className="font-mono text-xl font-bold tracking-wide text-blue-800 sm:text-2xl">#{report.id}</span><button type="button" onClick={onCopy} aria-label={text(language, "Copy report ID")} className="grid size-9 place-items-center rounded-lg bg-white text-blue-700 hover:bg-blue-100">{copied ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Copy className="size-4" />}</button></div><p role="status" className="mt-2 min-h-4 text-xs text-emerald-700">{text(language, copied ? "Copied to clipboard" : "Keep this ID to track your report")}</p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row"><PrimaryButton onClick={onTrack}>{text(language, "Track Status")} <ArrowRight className="size-4" /></PrimaryButton><button type="button" onClick={onHome} className="min-h-12 rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50">{text(language, "Back to Home")}</button></div>
    </div>
    <p className="mt-4 text-xs text-slate-400">{text(language, ISSUE_META[report.type].label)} · {text(language, "Severity")} {report.severity ?? 3}/5 · {report.locationName}</p>
  </section>;
}

function TrackingCard({ language, report, live, onResolved }: { language: Language; report: CitizenReport; live: boolean; onResolved: () => void }) {
  const rank = STATUS_RANK[report.status];
  const steps: { label: string; date?: string; active: boolean }[] = [
    { label: "Reported", date: report.reportedAt, active: true },
    { label: "Verified", date: report.verifiedAt, active: Boolean(report.verifiedAt) || rank >= 1 },
    { label: "In Progress", date: report.inProgressAt, active: Boolean(report.inProgressAt) || rank >= 2 },
    { label: "Resolved", date: report.resolvedAt, active: Boolean(report.resolvedAt) || rank >= 3 },
  ];
  return <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200">
    <div className="flex flex-col gap-3 bg-slate-50 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"><div className="min-w-0"><span className="font-mono text-xs font-bold tracking-wide text-slate-500">#{report.id}</span><h2 className="mt-1 text-lg font-bold">{text(language, report.title)}</h2><p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><MapPin className="size-3.5" />{report.locationName}</p><p className="mt-1 text-[11px] font-medium text-slate-500">{text(language, ISSUE_META[report.type].label)} · {text(language, "Severity")} {report.severity ?? 3}/5</p></div><StatusPill language={language} status={report.status} /></div>
    <div className="p-4 sm:p-6"><div className="flex items-center justify-between border-b border-slate-100 pb-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{text(language, "Current status")}</p><p className="mt-1 text-sm font-bold">{statusLabel(report.status, language)}</p></div><span className={`grid size-10 place-items-center rounded-xl ${ISSUE_META[report.type].soft} ${ISSUE_META[report.type].tone}`}><IssueIcon type={report.type} /></span></div>
      <ol className="mt-5 space-y-0">{steps.map((step, index) => <li key={step.label} className="relative flex min-h-[66px] gap-3">{index < steps.length - 1 && <span aria-hidden="true" className={`absolute left-[14px] top-8 h-[calc(100%-1rem)] w-px ${step.active && steps[index + 1].active ? "bg-emerald-300" : "bg-slate-200"}`} />}<span className={`z-10 grid size-[30px] shrink-0 place-items-center rounded-full ${step.active ? "bg-emerald-100 text-emerald-700" : "border border-slate-200 bg-white text-slate-300"}`}>{step.active ? <Check className="size-4" strokeWidth={2.5} /> : <Circle className="size-3" />}</span><span className="pt-0.5"><span className={`block text-sm font-semibold ${step.active ? "text-slate-800" : "text-slate-400"}`}>{text(language, step.label)}</span><span className="mt-0.5 block text-xs text-slate-500">{step.active ? (step.date ? formatDate(step.date, language) : text(language, "Updated by the command centre")) : text(language, "Awaiting update")}</span></span></li>)}</ol>
      {report.status === "resolved" && <button type="button" onClick={onResolved} className="mt-2 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">{text(language, "View resolution summary")} <ArrowRight className="size-4" /></button>}
      <p className="mt-3 text-[11px] leading-5 text-slate-400">{text(language, live ? "Live status from the Mangaluru command centre; it updates as crews act." : "This is a seeded or locally saved demo record, not tracked by the command centre.")}</p>
    </div>
  </div>;
}

function ResolvedView({ language, report, onHome, onTrack }: { language: Language; report: CitizenReport; onHome: () => void; onTrack: () => void }) {
  return <section className="mx-auto max-w-2xl py-8 text-center sm:py-14"><span className="mx-auto grid size-[68px] place-items-center rounded-full bg-emerald-100 text-emerald-700 ring-8 ring-emerald-50"><Check className="size-8" strokeWidth={3} /></span><p className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">{text(language, "Community update")}</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{text(language, "Issue Resolved!")}</h1><p className="mt-3 text-sm leading-6 text-slate-500">{text(language, "The reported issue has been fixed.")}</p>
    <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 text-left shadow-sm sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{text(language, "Resolution summary")}</p><div className="mt-4 flex items-center gap-3"><span className={`grid size-11 place-items-center rounded-xl ${ISSUE_META[report.type].soft} ${ISSUE_META[report.type].tone}`}><IssueIcon type={report.type} /></span><span><span className="block text-xs text-slate-400">{text(language, "Report ID")}</span><span className="font-mono text-sm font-bold text-slate-800">#{report.id}</span></span></div><div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2"><div><p className="text-xs text-slate-400">{text(language, "Issue type")}</p><p className="mt-1 text-sm font-semibold">{text(language, ISSUE_META[report.type].label)}</p></div><div><p className="text-xs text-slate-400">{text(language, "Resolved on")}</p><p className="mt-1 text-sm font-semibold">{formatDate(report.resolvedAt, language)}</p></div><div><p className="text-xs text-slate-400">{text(language, "Severity")}</p><p className="mt-1 text-sm font-semibold">{report.severity ?? 3}/5 · {text(language, SEVERITY_NAMES[report.severity ?? 3])}</p></div><div className="sm:col-span-2"><p className="text-xs text-slate-400">{text(language, "Location")}</p><p className="mt-1 text-sm font-semibold">{report.locationName}</p></div></div><div className="mt-6 flex flex-col gap-2 sm:flex-row"><PrimaryButton onClick={onHome}>{text(language, "Back to Home")} <ArrowRight className="size-4" /></PrimaryButton><button type="button" onClick={onTrack} className="min-h-12 rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:border-blue-200 hover:bg-blue-50">{text(language, "Track another issue")}</button></div></div>
  </section>;
}

const RTI_KEY = "mng-citizen-rti-v1";
interface FiledRti { id: string; subject: string; receivedAt: number; dueAt: number }
const isFiledRti = (v: unknown): v is FiledRti => {
  const x = v as Partial<FiledRti> | null;
  return !!x && typeof x.id === "string" && typeof x.subject === "string" && typeof x.receivedAt === "number" && typeof x.dueAt === "number";
};

/** Citizen RTI application: question + optional ward/asset scope, sent to the RTI desk; status follows the live ledger. */
function RtiView({ language, ledger, onBack }: { language: Language; ledger: LedgerEntry[]; onBack: () => void }) {
  const [subject, setSubject] = useState("");
  const [place, setPlace] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [filed, setFiled] = useState<FiledRti[]>([]);
  const [latest, setLatest] = useState<FiledRti | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const day = (ms: number) => new Date(ms).toLocaleDateString(language === "kn" ? "kn-IN" : "en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved: unknown = JSON.parse(window.localStorage.getItem(RTI_KEY) ?? "[]");
        if (Array.isArray(saved)) setFiled(saved.filter(isFiledRti));
      } catch { /* Browser storage unavailable: list starts empty. */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = subject.trim();
    if (question.length < 10) {
      setError("Describe the information you need in at least 10 characters.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/rti", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId: getDeviceId(), subject: question, localities: place ? [place] : [], categories: category ? [category] : [] }) });
      const data = (await res.json()) as Partial<FiledRti> & { error?: string };
      if (res.status === 429) setError("You have filed 3 RTI requests today. Try again tomorrow.");
      else if (!res.ok || !data.id || !data.receivedAt || !data.dueAt) setError(data.error ?? "The RTI desk could not accept this request.");
      else {
        const entry = { id: data.id, subject: question, receivedAt: data.receivedAt, dueAt: data.dueAt };
        const next = [entry, ...filed];
        setFiled(next);
        setLatest(entry);
        setSubject("");
        const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" }));
        try { window.localStorage.setItem(RTI_KEY, JSON.stringify(next)); } catch { /* Request is filed; only the local list is lost. */ }
      }
    } catch {
      setError("No connection. RTI requests go to the live command centre, so try again when you are online.");
    }
    setSending(false);
  }

  const field = "h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100";
  return <section className="mx-auto max-w-3xl">
    <BackButton language={language} onClick={onBack} />
    <div ref={top} className="mt-6 scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{text(language, "Right to Information · RTI Act 2005")}</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[34px]">{text(language, "File an RTI Request")}</h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">{text(language, "Ask the city for records on repairs, spending or response times. The city must reply within 30 days.")}</p>
      {latest && <div key={latest.id} role="status" className="mt-6 flex animate-in items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 duration-300 ease-out fade-in zoom-in-95 motion-reduce:animate-none"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-700" /><div className="min-w-0"><p className="text-sm font-bold text-emerald-900">{text(language, "Request filed")} · <span className="font-mono">{latest.id}</span></p><p className="mt-1 text-xs text-emerald-800">{text(language, "Reply due")} {day(latest.dueAt)}</p></div></div>}
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-5">
        <label className="block">
          <span className="mb-2 block text-sm font-bold">{text(language, "What information do you need?")}</span>
          <textarea value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={200} rows={3} placeholder={text(language, "e.g. Repair spending and dates for storm drains in my ward this year")} className="w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
          <span className="mt-1 block text-right text-xs text-slate-400">{subject.length}/200</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="mb-2 block text-sm font-bold">{text(language, "Ward / locality")}</span><select value={place} onChange={(event) => setPlace(event.target.value)} className={field}><option value="">{text(language, "All wards")}</option>{LOCALITIES.map((l) => <option key={l.name} value={l.name}>{l.name} · W{l.ward}</option>)}</select></label>
          <label className="block"><span className="mb-2 block text-sm font-bold">{text(language, "Asset type")}</span><select value={category} onChange={(event) => setCategory(event.target.value as Category | "")} className={field}><option value="">{text(language, "All types")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{text(language, CATEGORY_LABEL[c])}</option>)}</select></label>
        </div>
        <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-500"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-blue-700" />{text(language, "Demo: no name, address or fee is collected. Only your question and the ward and type you pick are sent.")}</p>
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{text(language, error)}</p>}
        <div className="flex justify-end border-t border-slate-100 pt-5"><PrimaryButton type="submit" disabled={sending}>{text(language, sending ? "Filing…" : "File RTI request")} <ArrowRight className="size-4" /></PrimaryButton></div>
      </form>
    </div>
    {filed.length > 0 && <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{text(language, "Your RTI requests")}</p>
      <ul className="mt-3 divide-y divide-slate-100">{filed.map((r) => {
        const done = isFulfilled(r.id, ledger);
        return <li key={r.id} className="flex animate-in items-start gap-3 py-3 duration-300 ease-out fade-in slide-in-from-top-1 motion-reduce:animate-none"><span className={`mt-1.5 size-2 shrink-0 rounded-full ${done ? "bg-emerald-500" : "bg-amber-500"}`} /><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">{r.subject}</span><span className="mt-0.5 block font-mono text-[11px] text-slate-500">{r.id} · {day(r.receivedAt)}</span></span><span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors duration-300 sm:text-xs ${done ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{done ? text(language, "Reply ready") : `${text(language, "Due")} ${day(r.dueAt)}`}</span></li>;
      })}</ul>
      <p className="mt-2 text-[11px] text-slate-400">{text(language, `Status updates live from the RTI desk. Statutory reply window: ${RTI_DAYS} days.`)}</p>
    </div>}
  </section>;
}
