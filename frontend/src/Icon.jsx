import {
  ArrowLeft, ArrowRight, Banknote, Bell, BicepsFlexed, CalendarCheck, Check, CircleAlert, Coins, Crown, Dices, Flame, Gamepad2, Gift,
  HandCoins, Handshake, ImageIcon, ImagePlus, Share2, Smile, Landmark, Laugh, LightbulbOff, Lock, Medal, MessageCircle, Moon, PartyPopper, ReceiptText, Shield, Sparkles, Star,
  Sun, Swords, Target, TrendingUp, Trophy, User, Users, Volume2, VolumeX, Wallet, X,
} from "lucide-react";

const ICONS = {
  back: ArrowLeft, next: ArrowRight, check: Check, close: X, alert: CircleAlert, info: Bell, lock: Lock, star: Star, fire: Flame,
  play: Gamepad2, friends: Users, wallet: Wallet, trophies: Medal, board: Trophy, user: User, chat: MessageCircle,
  sun: Sun, moon: Moon, soundOn: Volume2, soundOff: VolumeX,
  gift: Gift, loan: HandCoins, duel: Swords, calendar: CalendarCheck, bank: Landmark, cash: Banknote,
  juju: Sparkles, shield: Shield, party: PartyPopper,
  smile: Smile, image: ImageIcon, attach: ImagePlus, share: Share2,
  tease: Laugh, beg: HandCoins, boast: BicepsFlexed, respect: Handshake,
};

// Keys below match EVENTS and ACHIEVEMENTS in backend/app.py.
export const EVENT_ICON = { jackpot: Coins, owambe: PartyPopper, nepa: LightbulbOff };
export const TROPHY_ICON = {
  first_bet: Dices, winner: Trophy, hat_trick: Medal, sharp: Target, all_in: Flame, giant_killer: Swords, juju: Sparkles, shield: Shield,
  comeback: TrendingUp, moneybags: Wallet, dangote: Landmark, friend: Handshake, gossip: MessageCircle, samaritan: Gift, lender: HandCoins,
  debt_free: ReceiptText, banked: Banknote, duel: Users, duelist: Crown, regular: CalendarCheck,
};

export default function Icon({ name, of, size = 18 }) {
  const C = of || ICONS[name] || Star;
  return <C size={size} strokeWidth={2} aria-hidden="true" className="ic" />;
}
