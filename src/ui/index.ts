/**
 * src/ui — the design system.
 *
 * Tokens, one text primitive, the §5 component recipes and the §6 charts. Screens compose
 * from here and hold no design values of their own.
 *
 * The three rules that outrank convenience:
 *   1. Green and red mean profit and loss. Selection is white-on-dark.
 *   2. Hit targets are ≥44pt. Small controls grow their touch area, not their circle.
 *   3. Nothing animates that isn't in animations.md, and a price never animates at all.
 */

export * from './tokens';
export { FONTS, DISPLAY_FONT, familyFor, type FontWeightKey } from './fonts';
export {
  type as typeScale,
  roles,
  roleOf,
  numericRoles,
  numericVariants,
  variantColor,
  MIN_FONT_SIZE,
  MIN_GREY_FONT_SIZE,
  type Role,
  type TypeVariant,
} from './type';
export {
  DESIGN_WIDTH,
  DESIGN_HEIGHT,
  NARROW_WIDTH,
  SHORT_HEIGHT,
  metrics,
  scaleFont,
  hitTarget,
  snap,
} from './responsive';

export { MINUS, compactMoney, money, percent, price, quantity, vsStart, wholeMoney } from './format';
export {
  Text,
  Value,
  Price,
  pnlTone,
  useBalancesHidden,
  useSpokenFigure,
  FigureSpan,
  SplitFigure,
  type TextProps,
  type ValueProps,
  type PriceProps,
  type PriceTone,
} from './Text';
export {
  MASK,
  maskFigure,
  maskLine,
  maskMode,
  spokenFigure,
  type FigureKind,
  type MaskMode,
  type MaskedLine,
} from './mask';
export { Press, hitSlopFor, PRESSED_OPACITY, type PressProps } from './Press';
export { arrival, easing, timing, useReducedMotion } from './motion';

export { Screen, Fill, type ScreenProps } from './Screen';
export { PhoneFrame } from './PhoneFrame';
export { Row, type RowProps } from './Row';
export { Pill, PillRow, PillWrap, ChoiceChip, type PillProps, type PillRowProps } from './Pill';
export { Segmented, type SegmentedProps, type SegmentedOption } from './Segmented';
export { Stepper, type StepperProps } from './Stepper';
export { Switch, SwitchRow, type SwitchProps, type SwitchRowProps } from './Switch';
export {
  AgentOrb,
  AssetMark,
  type AgentOrbProps,
  type AgentStage,
  type OrbSize,
  type OrbStatus,
} from './AgentOrb';
export {
  SheetCard,
  BottomSheet,
  ConsequenceCard,
  type SheetCardProps,
  type BottomSheetProps,
} from './SheetCard';
export {
  Button,
  ButtonRow,
  ButtonPair,
  type ButtonProps,
  type ButtonRowProps,
  type ButtonVariant,
} from './Button';
export { HoldButton, type HoldButtonProps } from './HoldButton';
export { SwipeDeck, type SwipeDeckProps, type SwipeDirection } from './SwipeDeck';
export { StopCurtain, type StopCurtainProps, type StopState } from './StopCurtain';
export { Eyebrow, type EyebrowProps } from './Eyebrow';
export { BackButton, CloseButton, GlassDisc, IconButton, HeaderBar, NAV_DISC, type IconButtonProps } from './IconButton';
export { Progress, type ProgressProps } from './Progress';
export { Placeholder, LoadingRows, ErrorState, InlineError, EmptyState, EmptyList, FailureNote } from './States';
export { EMPTY_LISTS, emptyList, type EmptyListKey, type EmptyListCopy } from './emptyActions';
export { SignInPrompt, SignInButton, signIn } from './SignIn';
export { RadioCard, type RadioCardProps } from './RadioCard';
export { Keypad, KEYPAD_KEYS, type KeypadProps, type KeypadKey } from './Keypad';
export { Tag, DeltaChip, type TagProps, type TagTone } from './Tag';
export { NoteStrip, noteDotColor, type NoteStripProps, type NoteKind } from './NoteStrip';
export { StatTile, StatGrid, StatRow, type StatTileProps, type StatGridProps } from './StatTile';
export { TabBar, TAB_ORDER, type TabBarProps, type TabKey } from './TabBar';
export { TextTabs, ChipTabs, TimeChips, SortChip, type TabOption } from './Tabs';
export { ListRow, ChangePill, ColumnHeader, SectionHeader, type ListRowProps } from './ListRow';
export { Dock, DOCK_CLEARANCE, NoticeRow, EmptyLine, SearchField } from './Dock';

export * from './charts';
export { Ring, type RingProps } from './charts/Ring';
export { PnlBars } from './charts/PnlBars';
export {
  Sheet,
  InfoSheet,
  InfoButton,
  PickerSheet,
  MiniBadge,
  DetailRow,
  type SheetProps,
  type PickerOption,
} from './Sheet';
export { QuickAction, NavRow, NavGroup } from './QuickAction';
export { Panel, PanelIcon, PanelRow, StatPanel, StatPair, AmountHero, ArtHero, type PanelTone } from './Panel';
export { AgentMark } from './AgentMark';
export { XorrLogo, XorrLogoLavender, XorrLogoNight, XorrLogoSplit, XorrX, XorrWordmark, XORR_LOGO_OPTIONS, type XorrLogoOption } from './XorrLogo';
export { toast, ToastHost } from './Toast';
export { NoticeCard, SetupNotice, setupRequired, type NoticeCardProps, type NoticeTone } from './Notice';
export { CrewCrest, Emblem, WalletMark, crestLetters, identityGradient, identityHash, walletField } from './Identity';
