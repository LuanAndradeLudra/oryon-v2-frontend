// Os ícones que a resposta pode usar, pelo nome da Lucide (o modelo já os conhece). Nome fora da lista não desenha nada, e a peça do ícone sai sem deixar vazio (`temIcone`).

import { createElement } from 'react'
import {
  Activity, AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Award, Baby, Bell, Bone, Bot, Brain, Building2, Calendar, CalendarCheck, CalendarX, Check, CheckCircle2, Clock, Coffee, Compass, Copy,
  CreditCard, DollarSign, DoorOpen, Droplet, Ear, Eye, FileText, Filter, Flag, Flame, Frown, Gift, Headphones, Heart, HeartPulse, Home, Hourglass, Inbox, Laptop, Leaf, Lightbulb, Link, ListChecks, Lock, MapPin,
  Megaphone, Meh, MessageCircle, MinusCircle, Moon, Package, Pause, Percent, Phone, Pill, PiggyBank, Play, PlusCircle, Rocket, RefreshCw, Repeat, Scale, Search, Send, Settings, ShieldCheck, ShoppingBag, Smile,
  Sparkles, Star, Stethoscope, Sun, Syringe, Tag, Target, ThumbsDown, ThumbsUp, Timer, TrendingDown, TrendingUp, Trophy, User, UserCheck, UserPlus, UserX, Users, Wallet, Wrench, X, XCircle, Zap,
  type LucideIcon,
} from 'lucide-react-original'

const LISTA: Record<string, LucideIcon> = {
  Activity, AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Award, Baby, Bell, Bone, Bot, Brain, Building2, Calendar, CalendarCheck, CalendarX, Check, CheckCircle2, Clock, Coffee, Compass, Copy,
  CreditCard, DollarSign, DoorOpen, Droplet, Ear, Eye, FileText, Filter, Flag, Flame, Frown, Gift, Headphones, Heart, HeartPulse, Home, Hourglass, Inbox, Laptop, Leaf, Lightbulb, Link, ListChecks, Lock, MapPin,
  Megaphone, Meh, MessageCircle, MinusCircle, Moon, Package, Pause, Percent, Phone, Pill, PiggyBank, Play, PlusCircle, Rocket, RefreshCw, Repeat, Scale, Search, Send, Settings, ShieldCheck, ShoppingBag, Smile,
  Sparkles, Star, Stethoscope, Sun, Syringe, Tag, Target, ThumbsDown, ThumbsUp, Timer, TrendingDown, TrendingUp, Trophy, User, UserCheck, UserPlus, UserX, Users, Wallet, Wrench, X, XCircle, Zap,
}
/** Nomes vizinhos que o modelo costuma escrever. */
const OUTROS: Record<string, string> = {
  checkcircle: 'checkcircle2', circlecheck: 'checkcircle2', circlex: 'xcircle', warning: 'alerttriangle', trianglealert: 'alerttriangle', message: 'messagecircle', messagesquare: 'messagecircle', chat: 'messagecircle', whatsapp: 'messagecircle',
  building: 'building2', hospital: 'building2', money: 'dollarsign', dollar: 'dollarsign', coins: 'wallet', banknote: 'wallet', bulb: 'lightbulb', robot: 'bot', team: 'users', person: 'user', alarmclock: 'timer', bandage: 'heartpulse',
  mappinned: 'mappin', location: 'mappin', shield: 'shieldcheck', list: 'listchecks', clipboardlist: 'listchecks', clipboard: 'filetext', phonecall: 'phone', house: 'home', refreshccw: 'refreshcw', cog: 'settings', mail: 'inbox', stop: 'pause', fire: 'flame', plus: 'pluscircle', minus: 'minuscircle',
  plug: 'link', plugzap: 'link', unplug: 'link', calendarsync: 'calendarcheck', calendardays: 'calendar', blocks: 'package', puzzle: 'package', layers: 'package', boxes: 'package',
}
const chave = (n: string): string => n.toLowerCase().replace(/[^a-z0-9]/g, '')
const PELO_NOME = new Map(Object.entries(LISTA).map(([n, C]) => [chave(n), C]))

const achar = (nome: string): LucideIcon | undefined => PELO_NOME.get(chave(nome)) ?? PELO_NOME.get(OUTROS[chave(nome)] ?? '')
/** Se o nome tem desenho: o `<icon>` com nome desconhecido sai inteiro, sem deixar o lugar vazio no cartão. */
export const temIcone = (nome: string): boolean => achar(nome) !== undefined

export function Icone({ nome, tamanho, cor }: { nome: string; tamanho: number; cor?: string }) {
  const C = achar(nome)
  // O ícone vem de uma tabela fixa: não é um componente criado aqui.
  return C ? createElement(C, { size: tamanho, color: cor ?? 'currentColor', strokeWidth: tamanho >= 36 ? 1.5 : 1.9, 'aria-hidden': true, className: 'c5-ui-icone' }) : null
}
