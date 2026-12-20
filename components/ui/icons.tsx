/**
 * GMS icon set. Phosphor icons, exported under the names the app already uses.
 * Concept icons (navigation, records, documents) render duotone; small utility
 * glyphs (check, close, carets, arrows, plus) render bold so they stay crisp at 12–16px.
 */
import { forwardRef, type ComponentType, type SVGProps } from 'react';
import type { Icon as PhosphorIcon, IconWeight } from '@phosphor-icons/react';
import {
  ArrowCounterClockwise,
  Database as PDatabase,
  ChartPieSlice,
  ArrowDownLeft as PArrowDownLeft,
  ArrowDownRight as PArrowDownRight,
  ArrowLeft as PArrowLeft,
  ArrowRight as PArrowRight,
  ArrowUpRight as PArrowUpRight,
  ArrowsIn,
  ArrowsLeftRight,
  ArrowsOut,
  Bank,
  Bell as PBell,
  Calculator as PCalculator,
  CalendarCheck,
  CalendarDots,
  CaretDown,
  CaretUp,
  CaretLeft,
  CaretRight,
  ChartBar,
  ChatCircle,
  Check as PCheck,
  CheckCircle,
  Circle as PCircle,
  ClipboardText,
  Clock as PClock,
  Compass as PCompass,
  Copy as PCopy,
  Cube,
  DownloadSimple,
  Factory as PFactory,
  Fan as PFan,
  FileText as PFileText,
  FolderPlus as PFolderPlus,
  GearSix,
  Info as PInfo,
  List,
  ListChecks,
  Lock as PLock,
  MagnifyingGlass,
  MapTrifold,
  Money,
  Moon as PMoon,
  Package as PPackage,
  PencilSimple,
  Plus as PPlus,
  Printer as PPrinter,
  Receipt as PReceipt,
  Recycle as PRecycle,
  Scales,
  SidebarSimple,
  TreeStructure,
  SignOut as PSignOut,
  CircleNotch as PCircleNotch,
  SlidersHorizontal as PSlidersHorizontal,
  SquaresFour,
  Stack,
  StackSimple,
  Trash,
  TrendUp,
  Truck as PTruck,
  User,
  Users as PUsers,
  Wallet as PWallet,
  Warning,
  WarningCircle,
  WhatsappLogo,
  Wrench as PWrench,
  SpeakerHigh,
  SpeakerSlash,
  Phone as PPhone,
  PaperPlaneTilt,
  X as PX,
} from '@phosphor-icons/react/dist/ssr';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'ref'> & {
  size?: number | string;
  weight?: IconWeight;
  /** Accepted for compatibility with the previous icon set; Phosphor draws fills, not strokes. */
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
};

export type LucideIcon = ComponentType<IconProps>;
export type AppIcon = LucideIcon;

function icon(Base: PhosphorIcon, defaultWeight: IconWeight, name: string): LucideIcon {
  const Wrapped = forwardRef<SVGSVGElement, IconProps>(function GmsIcon(
    { strokeWidth: _strokeWidth, absoluteStrokeWidth: _absolute, weight, ...props },
    ref,
  ) {
    return <Base ref={ref} weight={weight ?? defaultWeight} aria-hidden={props['aria-label'] ? undefined : true} {...props} />;
  });
  Wrapped.displayName = name;
  return Wrapped as unknown as LucideIcon;
}

const duo = (Base: PhosphorIcon, name: string) => icon(Base, 'duotone', name);
const glyph = (Base: PhosphorIcon, name: string) => icon(Base, 'bold', name);

// Concept icons
export const AlertCircle = duo(WarningCircle, 'AlertCircle');
export const AlertTriangle = duo(Warning, 'AlertTriangle');
export const TriangleAlert = duo(Warning, 'TriangleAlert');
export const Banknote = duo(Money, 'Banknote');
export const BarChart3 = duo(ChartBar, 'BarChart3');
export const Database = duo(PDatabase, 'Database');
export const PieChart = duo(ChartPieSlice, 'PieChart');
export const Bell = duo(PBell, 'Bell');
export const Boxes = duo(Cube, 'Boxes');
export const Calculator = duo(PCalculator, 'Calculator');
export const CalendarClock = duo(CalendarCheck, 'CalendarClock');
export const CalendarDays = duo(CalendarDots, 'CalendarDays');
export const CheckCircle2 = duo(CheckCircle, 'CheckCircle2');
export const CircleHelp = duo(PInfo, 'CircleHelp');
export const ClipboardCheck = duo(ClipboardText, 'ClipboardCheck');
export const ClipboardList = duo(ListChecks, 'ClipboardList');
export const Clock = duo(PClock, 'Clock');
export const Clock3 = duo(PClock, 'Clock3');
export const Compass = duo(PCompass, 'Compass');
export const Copy = duo(PCopy, 'Copy');
export const Factory = duo(PFactory, 'Factory');
export const Fan = duo(PFan, 'Fan');
export const FileText = duo(PFileText, 'FileText');
export const FolderPlus = duo(PFolderPlus, 'FolderPlus');
export const Info = duo(PInfo, 'Info');
export const Landmark = duo(Bank, 'Landmark');
export const Layers = duo(Stack, 'Layers');
export const Layers3 = duo(StackSimple, 'Layers3');
export const LayoutGrid = duo(SquaresFour, 'LayoutGrid');
export const Lock = duo(PLock, 'Lock');
export const Map = duo(MapTrifold, 'Map');
export const MessageCircle = duo(ChatCircle, 'MessageCircle');
export const WhatsApp = duo(WhatsappLogo, 'WhatsApp');
export const Volume2 = duo(SpeakerHigh, 'Volume2');
export const VolumeX = duo(SpeakerSlash, 'VolumeX');
export const Phone = duo(PPhone, 'Phone');
export const Send = duo(PaperPlaneTilt, 'Send');
export const Moon = duo(PMoon, 'Moon');
export const LogOut = duo(PSignOut, 'LogOut');
export const Package = duo(PPackage, 'Package');
export const Printer = duo(PPrinter, 'Printer');
export const Receipt = duo(PReceipt, 'Receipt');
export const Recycle = duo(PRecycle, 'Recycle');
export const Scale = duo(Scales, 'Scale');
export const Settings = duo(GearSix, 'Settings');
export const SlidersHorizontal = duo(PSlidersHorizontal, 'SlidersHorizontal');
export const Trash2 = duo(Trash, 'Trash2');
export const TrendingUp = duo(TrendUp, 'TrendingUp');
export const Truck = duo(PTruck, 'Truck');
export const Wrench = duo(PWrench, 'Wrench');
export const UserRound = duo(User, 'UserRound');
export const Users = duo(PUsers, 'Users');
export const Wallet = duo(PWallet, 'Wallet');
export const PanelLeftClose = duo(SidebarSimple, 'PanelLeftClose');
export const PanelLeftOpen = duo(SidebarSimple, 'PanelLeftOpen');
export const MenuTree = duo(TreeStructure, 'MenuTree');
export const Pencil = duo(PencilSimple, 'Pencil');

// Utility glyphs
export const Loader = glyph(PCircleNotch, 'Loader');
export const ArrowDownLeft = glyph(PArrowDownLeft, 'ArrowDownLeft');
export const ArrowDownRight = glyph(PArrowDownRight, 'ArrowDownRight');
export const ArrowLeft = glyph(PArrowLeft, 'ArrowLeft');
export const ArrowLeftRight = glyph(ArrowsLeftRight, 'ArrowLeftRight');
export const ArrowRight = glyph(PArrowRight, 'ArrowRight');
export const ArrowUpRight = glyph(PArrowUpRight, 'ArrowUpRight');
export const Check = glyph(PCheck, 'Check');
export const ChevronDown = glyph(CaretDown, 'ChevronDown');
export const ChevronUp = glyph(CaretUp, 'ChevronUp');
export const ChevronLeft = glyph(CaretLeft, 'ChevronLeft');
export const ChevronRight = glyph(CaretRight, 'ChevronRight');
export const Circle = glyph(PCircle, 'Circle');
export const Download = glyph(DownloadSimple, 'Download');
export const Maximize2 = glyph(ArrowsOut, 'Maximize2');
export const Menu = glyph(List, 'Menu');
export const Minimize2 = glyph(ArrowsIn, 'Minimize2');
export const Plus = glyph(PPlus, 'Plus');
export const RotateCcw = glyph(ArrowCounterClockwise, 'RotateCcw');
export const Search = glyph(MagnifyingGlass, 'Search');
export const X = glyph(PX, 'X');
