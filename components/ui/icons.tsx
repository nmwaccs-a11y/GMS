/**
 * GMS icon set. Phosphor icons, exported under the names the app already uses.
 * Concept icons (navigation, records, documents) render regular with a slightly heavier line, because at 16px
 * Phosphor's own 1px line and duotone's pale fill look hazy; the open page's menu icon alone is duotone.
 * Small utility glyphs (check, close, carets, arrows, plus) render bold.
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
  Sparkle,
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
    const drawn = weight ?? defaultWeight;
    // Phosphor fills its shapes; a stroke in the same colour (in 256ths of the icon) thickens the line.
    const line = drawn === 'regular' || drawn === 'duotone' ? { stroke: 'currentColor', strokeWidth: 5 } : {};
    return <Base ref={ref} weight={drawn} {...line} aria-hidden={props['aria-label'] ? undefined : true} {...props} />;
  });
  Wrapped.displayName = name;
  return Wrapped as unknown as LucideIcon;
}

const concept = (Base: PhosphorIcon, name: string) => icon(Base, 'regular', name);
const glyph = (Base: PhosphorIcon, name: string) => icon(Base, 'bold', name);

// Concept icons
export const AlertCircle = concept(WarningCircle, 'AlertCircle');
export const AlertTriangle = concept(Warning, 'AlertTriangle');
export const TriangleAlert = concept(Warning, 'TriangleAlert');
export const Banknote = concept(Money, 'Banknote');
export const BarChart3 = concept(ChartBar, 'BarChart3');
export const Database = concept(PDatabase, 'Database');
export const PieChart = concept(ChartPieSlice, 'PieChart');
export const Bell = concept(PBell, 'Bell');
export const Boxes = concept(Cube, 'Boxes');
export const Calculator = concept(PCalculator, 'Calculator');
export const CalendarClock = concept(CalendarCheck, 'CalendarClock');
export const CalendarDays = concept(CalendarDots, 'CalendarDays');
export const CheckCircle2 = concept(CheckCircle, 'CheckCircle2');
export const CircleHelp = concept(PInfo, 'CircleHelp');
export const ClipboardCheck = concept(ClipboardText, 'ClipboardCheck');
export const ClipboardList = concept(ListChecks, 'ClipboardList');
export const Clock = concept(PClock, 'Clock');
export const Clock3 = concept(PClock, 'Clock3');
export const Compass = concept(PCompass, 'Compass');
export const Copy = concept(PCopy, 'Copy');
export const Factory = concept(PFactory, 'Factory');
export const Fan = concept(PFan, 'Fan');
export const FileText = concept(PFileText, 'FileText');
export const FolderPlus = concept(PFolderPlus, 'FolderPlus');
export const Info = concept(PInfo, 'Info');
export const Landmark = concept(Bank, 'Landmark');
export const Layers = concept(Stack, 'Layers');
export const Layers3 = concept(StackSimple, 'Layers3');
export const LayoutGrid = concept(SquaresFour, 'LayoutGrid');
export const Lock = concept(PLock, 'Lock');
export const Map = concept(MapTrifold, 'Map');
export const MessageCircle = concept(ChatCircle, 'MessageCircle');
export const WhatsApp = concept(WhatsappLogo, 'WhatsApp');
export const Volume2 = concept(SpeakerHigh, 'Volume2');
export const VolumeX = concept(SpeakerSlash, 'VolumeX');
export const Phone = concept(PPhone, 'Phone');
export const Send = concept(PaperPlaneTilt, 'Send');
export const Moon = concept(PMoon, 'Moon');
export const LogOut = concept(PSignOut, 'LogOut');
export const Package = concept(PPackage, 'Package');
export const Printer = concept(PPrinter, 'Printer');
export const Receipt = concept(PReceipt, 'Receipt');
export const Recycle = concept(PRecycle, 'Recycle');
export const Scale = concept(Scales, 'Scale');
export const Settings = concept(GearSix, 'Settings');
export const SlidersHorizontal = concept(PSlidersHorizontal, 'SlidersHorizontal');
export const Trash2 = concept(Trash, 'Trash2');
export const TrendingUp = concept(TrendUp, 'TrendingUp');
export const Truck = concept(PTruck, 'Truck');
export const Wrench = concept(PWrench, 'Wrench');
export const UserRound = concept(User, 'UserRound');
export const Users = concept(PUsers, 'Users');
export const Wallet = concept(PWallet, 'Wallet');
export const PanelLeftClose = concept(SidebarSimple, 'PanelLeftClose');
export const PanelLeftOpen = concept(SidebarSimple, 'PanelLeftOpen');
export const MenuTree = concept(TreeStructure, 'MenuTree');
export const Pencil = concept(PencilSimple, 'Pencil');
export const Sparkles = concept(Sparkle, 'Sparkles');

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
