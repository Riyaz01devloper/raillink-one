/**
 * Real-world Indian Rail Stations, High-Speed/Express Train Corridors,
 * City Metro Networks, and Uber-style EV Cab Tiers.
 *
 * NOTE: Live seat availability, waitlist confirmation probability, metro countdowns,
 * and EV cab ETAs/driver positions are computed deterministically from wall-clock time
 * inside this simulated transit layer (no external IRCTC/Uber API credentials required).
 */

const STATIONS = {
  NDLS: { code: 'NDLS', name: 'New Delhi', city: 'Delhi NCR', state: 'Delhi', metroNetwork: 'Delhi Metro (DMRC)' },
  AGC: { code: 'AGC', name: 'Agra Cantt', city: 'Agra', state: 'Uttar Pradesh', metroNetwork: 'Agra Metro (UPMRC)' },
  JAI: { code: 'JAI', name: 'Jaipur Junction', city: 'Jaipur', state: 'Rajasthan', metroNetwork: 'Jaipur Metro (JMRC)' },
  BPL: { code: 'BPL', name: 'Bhopal Junction', city: 'Bhopal', state: 'Madhya Pradesh', metroNetwork: 'Bhopal Metro (Priority)' },
  LKO: { code: 'LKO', name: 'Lucknow Charbagh', city: 'Lucknow', state: 'Uttar Pradesh', metroNetwork: 'Lucknow Metro (UPMRC)' },
  CNB: { code: 'CNB', name: 'Kanpur Central', city: 'Kanpur', state: 'Uttar Pradesh', metroNetwork: 'Kanpur Metro (UPMRC)' },
  VNS: { code: 'VNS', name: 'Varanasi Junction', city: 'Varanasi', state: 'Uttar Pradesh', metroNetwork: 'Varanasi Rapid Transit' },
  MMCT: { code: 'MMCT', name: 'Mumbai Central', city: 'Mumbai', state: 'Maharashtra', metroNetwork: 'Mumbai Metro (MMRDA)' },
  PUNE: { code: 'PUNE', name: 'Pune Junction', city: 'Pune', state: 'Maharashtra', metroNetwork: 'Pune Metro (Maha Metro)' },
  ADI: { code: 'ADI', name: 'Ahmedabad Junction', city: 'Ahmedabad', state: 'Gujarat', metroNetwork: 'Ahmedabad Metro (GMRC)' },
  SBC: { code: 'SBC', name: 'KSR Bengaluru', city: 'Bengaluru', state: 'Karnataka', metroNetwork: 'Namma Metro (BMRCL)' },
  MAS: { code: 'MAS', name: 'MGR Chennai Central', city: 'Chennai', state: 'Tamil Nadu', metroNetwork: 'Chennai Metro (CMRL)' },
  HYB: { code: 'HYB', name: 'Hyderabad Deccan', city: 'Hyderabad', state: 'Telangana', metroNetwork: 'Hyderabad Metro (HMRL)' },
  HWH: { code: 'HWH', name: 'Howrah Junction', city: 'Kolkata', state: 'West Bengal', metroNetwork: 'Kolkata Metro' },
};

// Train class pricing multipliers & labels (relative to base EC fare)
// Default `CC` on NDLS-AGC 06:30 keeps exact ₹1000 fare for backward compatibility with QA-02.
const TRAIN_CLASSES = {
  SL: { code: 'SL', label: 'Sleeper Class', multiplier: 0.42 },
  CC: { code: 'CC', label: 'AC Chair Car', multiplier: 1.0 },
  EC: { code: 'EC', label: 'Executive Chair Car', multiplier: 1.65 },
  '3A': { code: '3A', label: 'AC 3-Tier', multiplier: 1.15 },
  '2A': { code: '2A', label: 'AC 2-Tier', multiplier: 1.55 },
  '1A': { code: '1A', label: 'AC First Class', multiplier: 2.2 },
};

// Real-world Indian train schedules by corridor (departure times in IST)
const TRAIN_CORRIDORS = {
  'NDLS-AGC': [
    { trainNumber: '12050', trainName: 'Gatimaan Express', category: 'Semi-HSR', departureSlot: '06:30', durationMinutes: 100, distanceKm: 195, baseFare: 1000, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Fri)', platform: '9', punctuality: 96, stops: ['NDLS', 'NZM', 'AGC'] },
    { trainNumber: '20172', trainName: 'Vande Bharat Express', category: 'Vande Bharat', departureSlot: '09:45', durationMinutes: 102, distanceKm: 195, baseFare: 1050, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Sat)', platform: '16', punctuality: 97, stops: ['NDLS', 'MTJ', 'AGC'] },
    { trainNumber: '12002', trainName: 'Bhopal Shatabdi', category: 'Shatabdi', departureSlot: '15:10', durationMinutes: 112, distanceKm: 195, baseFare: 1100, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '1', punctuality: 94, stops: ['NDLS', 'MTJ', 'AGC'] },
    { trainNumber: '12280', trainName: 'Taj Superfast Express', category: 'Superfast', departureSlot: '18:30', durationMinutes: 128, distanceKm: 195, baseFare: 1150, defaultClass: 'CC', classes: ['CC', '3A', '2A'], daysOfWeek: 'Daily', platform: '5', punctuality: 89, stops: ['NDLS', 'NZM', 'FDB', 'MTJ', 'AGC'] },
  ],
  'AGC-NDLS': [
    { trainNumber: '12049', trainName: 'Gatimaan Express', category: 'Semi-HSR', departureSlot: '06:30', durationMinutes: 100, distanceKm: 195, baseFare: 1000, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Fri)', platform: '1', punctuality: 95, stops: ['AGC', 'NZM', 'NDLS'] },
    { trainNumber: '20171', trainName: 'Vande Bharat Express', category: 'Vande Bharat', departureSlot: '10:15', durationMinutes: 105, distanceKm: 195, baseFare: 1060, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Sat)', platform: '1', punctuality: 96, stops: ['AGC', 'MTJ', 'NDLS'] },
    { trainNumber: '12001', trainName: 'New Delhi Shatabdi', category: 'Shatabdi', departureSlot: '16:40', durationMinutes: 118, distanceKm: 195, baseFare: 1110, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '2', punctuality: 93, stops: ['AGC', 'MTJ', 'NDLS'] },
    { trainNumber: '12279', trainName: 'Taj Superfast Express', category: 'Superfast', departureSlot: '18:55', durationMinutes: 132, distanceKm: 195, baseFare: 940, defaultClass: 'CC', classes: ['CC', '3A', '2A'], daysOfWeek: 'Daily', platform: '3', punctuality: 88, stops: ['AGC', 'MTJ', 'FDB', 'NZM', 'NDLS'] },
  ],
  'NDLS-JAI': [
    { trainNumber: '20978', trainName: 'Ajmer Vande Bharat', category: 'Vande Bharat', departureSlot: '06:10', durationMinutes: 225, distanceKm: 303, baseFare: 1080, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '8', punctuality: 97, stops: ['NDLS', 'GGN', 'AWR', 'JAI'] },
    { trainNumber: '12015', trainName: 'Ajmer Shatabdi', category: 'Shatabdi', departureSlot: '09:30', durationMinutes: 255, distanceKm: 303, baseFare: 980, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '1', punctuality: 94, stops: ['NDLS', 'DEC', 'GGN', 'RE', 'AWR', 'JAI'] },
    { trainNumber: '12985', trainName: 'Jaipur Double Decker', category: 'Superfast', departureSlot: '17:35', durationMinutes: 270, distanceKm: 303, baseFare: 680, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '12', punctuality: 90, stops: ['NDLS', 'DEC', 'GGN', 'AWR', 'JAI'] },
  ],
  'JAI-NDLS': [
    { trainNumber: '20977', trainName: 'Delhi Vande Bharat', category: 'Vande Bharat', departureSlot: '07:50', durationMinutes: 220, distanceKm: 303, baseFare: 1080, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '3', punctuality: 96, stops: ['JAI', 'AWR', 'GGN', 'NDLS'] },
    { trainNumber: '12016', trainName: 'New Delhi Shatabdi', category: 'Shatabdi', departureSlot: '17:45', durationMinutes: 260, distanceKm: 303, baseFare: 990, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '2', punctuality: 92, stops: ['JAI', 'AWR', 'RE', 'GGN', 'NDLS'] },
  ],
  'NDLS-LKO': [
    { trainNumber: '82502', trainName: 'Tejas Express', category: 'Tejas', departureSlot: '06:30', durationMinutes: 375, distanceKm: 511, baseFare: 1320, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Tue)', platform: '12', punctuality: 95, stops: ['NDLS', 'GZB', 'CNB', 'LKO'] },
    { trainNumber: '12004', trainName: 'Lucknow Swarn Shatabdi', category: 'Shatabdi', departureSlot: '09:10', durationMinutes: 400, distanceKm: 511, baseFare: 1180, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '1', punctuality: 93, stops: ['NDLS', 'GZB', 'ALJN', 'CNB', 'LKO'] },
    { trainNumber: '12430', trainName: 'Lucknow AC Superfast', category: 'Superfast', departureSlot: '20:50', durationMinutes: 430, distanceKm: 511, baseFare: 1120, defaultClass: '3A', classes: ['3A', '2A', '1A'], daysOfWeek: 'Daily', platform: '6', punctuality: 89, stops: ['NDLS', 'MB', 'BE', 'LKO'] },
  ],
  'LKO-NDLS': [
    { trainNumber: '82501', trainName: 'Tejas Express', category: 'Tejas', departureSlot: '06:10', durationMinutes: 375, distanceKm: 511, baseFare: 1320, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Tue)', platform: '6', punctuality: 95, stops: ['LKO', 'CNB', 'GZB', 'NDLS'] },
    { trainNumber: '12003', trainName: 'Swarn Shatabdi', category: 'Shatabdi', departureSlot: '15:35', durationMinutes: 405, distanceKm: 511, baseFare: 1180, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '1', punctuality: 92, stops: ['LKO', 'CNB', 'ALJN', 'NDLS'] },
  ],
  'NDLS-VNS': [
    { trainNumber: '22436', trainName: 'Vande Bharat Express', category: 'Vande Bharat', departureSlot: '06:00', durationMinutes: 480, distanceKm: 759, baseFare: 1750, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Thu)', platform: '16', punctuality: 97, stops: ['NDLS', 'CNB', 'PRYJ', 'VNS'] },
    { trainNumber: '22416', trainName: 'Afternoon Vande Bharat', category: 'Vande Bharat', departureSlot: '15:00', durationMinutes: 485, distanceKm: 759, baseFare: 1780, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Tue)', platform: '14', punctuality: 96, stops: ['NDLS', 'CNB', 'PRYJ', 'VNS'] },
  ],
  'NDLS-CNB': [
    { trainNumber: '22436', trainName: 'Vande Bharat Express', category: 'Vande Bharat', departureSlot: '06:00', durationMinutes: 248, distanceKm: 440, baseFare: 1140, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Thu)', platform: '16', punctuality: 97, stops: ['NDLS', 'CNB'] },
    { trainNumber: '12004', trainName: 'Swarn Shatabdi', category: 'Shatabdi', departureSlot: '09:10', durationMinutes: 295, distanceKm: 440, baseFare: 990, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '1', punctuality: 93, stops: ['NDLS', 'GZB', 'ALJN', 'CNB'] },
  ],
  'NDLS-BPL': [
    { trainNumber: '20172', trainName: 'Rani Kamalapati Vande Bharat', category: 'Vande Bharat', departureSlot: '06:30', durationMinutes: 450, distanceKm: 707, baseFare: 1680, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Sat)', platform: '16', punctuality: 96, stops: ['NDLS', 'AGC', 'GWL', 'VGLJ', 'BPL'] },
    { trainNumber: '12002', trainName: 'Bhopal Shatabdi', category: 'Shatabdi', departureSlot: '09:45', durationMinutes: 480, distanceKm: 707, baseFare: 1490, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '1', punctuality: 93, stops: ['NDLS', 'MTJ', 'AGC', 'GWL', 'VGLJ', 'BPL'] },
  ],
  'MMCT-PUNE': [
    { trainNumber: '12123', trainName: 'Deccan Queen Express', category: 'Superfast', departureSlot: '07:15', durationMinutes: 190, distanceKm: 192, baseFare: 520, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '7', punctuality: 95, stops: ['MMCT', 'DR', 'KYN', 'LNL', 'PUNE'] },
    { trainNumber: '22225', trainName: 'Solapur Vande Bharat', category: 'Vande Bharat', departureSlot: '16:05', durationMinutes: 175, distanceKm: 192, baseFare: 790, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '18', punctuality: 97, stops: ['MMCT', 'DR', 'THN', 'KYN', 'PUNE'] },
    { trainNumber: '11007', trainName: 'Deccan Express', category: 'Express', departureSlot: '18:30', durationMinutes: 215, distanceKm: 192, baseFare: 440, defaultClass: 'CC', classes: ['CC', '3A'], daysOfWeek: 'Daily', platform: '4', punctuality: 89, stops: ['MMCT', 'DR', 'KJT', 'LNL', 'PUNE'] },
  ],
  'PUNE-MMCT': [
    { trainNumber: '12124', trainName: 'Deccan Queen Express', category: 'Superfast', departureSlot: '07:15', durationMinutes: 195, distanceKm: 192, baseFare: 520, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '1', punctuality: 96, stops: ['PUNE', 'LNL', 'KYN', 'DR', 'MMCT'] },
    { trainNumber: '22226', trainName: 'Mumbai Vande Bharat', category: 'Vande Bharat', departureSlot: '09:20', durationMinutes: 178, distanceKm: 192, baseFare: 790, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '3', punctuality: 97, stops: ['PUNE', 'KYN', 'THN', 'DR', 'MMCT'] },
  ],
  'MMCT-ADI': [
    { trainNumber: '20901', trainName: 'Gandhinagar Vande Bharat', category: 'Vande Bharat', departureSlot: '06:00', durationMinutes: 325, distanceKm: 492, baseFare: 1290, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '4', punctuality: 98, stops: ['MMCT', 'BVI', 'VAPI', 'ST', 'BRC', 'ADI'] },
    { trainNumber: '82901', trainName: 'Ahmedabad Tejas Express', category: 'Tejas', departureSlot: '15:40', durationMinutes: 375, distanceKm: 492, baseFare: 1410, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Thu)', platform: '3', punctuality: 94, stops: ['MMCT', 'BVI', 'VAPI', 'ST', 'BRC', 'ADI'] },
    { trainNumber: '12009', trainName: 'Ahmedabad Shatabdi', category: 'Shatabdi', departureSlot: '06:25', durationMinutes: 380, distanceKm: 492, baseFare: 1180, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Sun)', platform: '1', punctuality: 93, stops: ['MMCT', 'BVI', 'VAPI', 'ST', 'BRC', 'ADI'] },
  ],
  'ADI-MMCT': [
    { trainNumber: '20902', trainName: 'Mumbai Vande Bharat', category: 'Vande Bharat', departureSlot: '14:40', durationMinutes: 325, distanceKm: 492, baseFare: 1290, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '1', punctuality: 97, stops: ['ADI', 'BRC', 'ST', 'VAPI', 'BVI', 'MMCT'] },
    { trainNumber: '82902', trainName: 'Mumbai Tejas Express', category: 'Tejas', departureSlot: '06:40', durationMinutes: 375, distanceKm: 492, baseFare: 1410, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Thu)', platform: '4', punctuality: 94, stops: ['ADI', 'BRC', 'ST', 'VAPI', 'BVI', 'MMCT'] },
  ],
  'SBC-MAS': [
    { trainNumber: '20608', trainName: 'Chennai Vande Bharat', category: 'Vande Bharat', departureSlot: '07:50', durationMinutes: 270, distanceKm: 362, baseFare: 1090, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '7', punctuality: 97, stops: ['SBC', 'KPD', 'MAS'] },
    { trainNumber: '12008', trainName: 'Chennai Shatabdi', category: 'Shatabdi', departureSlot: '16:15', durationMinutes: 295, distanceKm: 362, baseFare: 960, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Tue)', platform: '1', punctuality: 94, stops: ['SBC', 'BNC', 'KPD', 'MAS'] },
    { trainNumber: '12610', trainName: 'Chennai Intercity SF', category: 'Superfast', departureSlot: '08:00', durationMinutes: 365, distanceKm: 362, baseFare: 640, defaultClass: 'CC', classes: ['CC', '3A'], daysOfWeek: 'Daily', platform: '3', punctuality: 90, stops: ['SBC', 'KJM', 'JTJ', 'KPD', 'AJJ', 'MAS'] },
  ],
  'MAS-SBC': [
    { trainNumber: '20607', trainName: 'Mysuru Vande Bharat', category: 'Vande Bharat', departureSlot: '05:50', durationMinutes: 270, distanceKm: 362, baseFare: 1090, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '2', punctuality: 98, stops: ['MAS', 'KPD', 'SBC'] },
    { trainNumber: '12007', trainName: 'Mysuru Shatabdi', category: 'Shatabdi', departureSlot: '06:00', durationMinutes: 295, distanceKm: 362, baseFare: 960, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Tue)', platform: '4', punctuality: 95, stops: ['MAS', 'KPD', 'BNC', 'SBC'] },
  ],
  'HYB-SBC': [
    { trainNumber: '20703', trainName: 'Yesvantpur Vande Bharat', category: 'Vande Bharat', departureSlot: '05:45', durationMinutes: 510, distanceKm: 618, baseFare: 1540, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily (ex Wed)', platform: '10', punctuality: 96, stops: ['HYB', 'KCG', 'KRNT', 'ATP', 'SBC'] },
    { trainNumber: '12785', trainName: 'Kacheguda SF Express', category: 'Superfast', departureSlot: '19:05', durationMinutes: 640, distanceKm: 618, baseFare: 1120, defaultClass: '3A', classes: ['3A', '2A', '1A'], daysOfWeek: 'Daily', platform: '1', punctuality: 91, stops: ['HYB', 'MBNR', 'KRNT', 'DMM', 'SBC'] },
  ],
  'HWH-VNS': [
    { trainNumber: '12301', trainName: 'Howrah Rajdhani Express', category: 'Rajdhani', departureSlot: '16:50', durationMinutes: 590, distanceKm: 678, baseFare: 1620, defaultClass: '3A', classes: ['3A', '2A', '1A'], daysOfWeek: 'Daily (ex Sun)', platform: '9', punctuality: 95, stops: ['HWH', 'ASN', 'DHN', 'GAYA', 'VNS'] },
    { trainNumber: '12369', trainName: 'Kumbh Superfast Express', category: 'Superfast', departureSlot: '13:00', durationMinutes: 690, distanceKm: 678, baseFare: 1090, defaultClass: '3A', classes: ['3A', '2A'], daysOfWeek: 'Daily', platform: '11', punctuality: 88, stops: ['HWH', 'BWN', 'MDP', 'PNBE', 'VNS'] },
  ],
  'CNB-MMCT': [
    { trainNumber: '12533', trainName: 'Pushpak Express', category: 'Superfast', departureSlot: '23:10', durationMinutes: 1345, distanceKm: 1353, baseFare: 1680, defaultClass: '3A', classes: ['3A', '2A', '1A'], daysOfWeek: 'Daily', platform: '4', punctuality: 90, stops: ['CNB', 'VGLJ', 'BPL', 'BRC', 'MMCT'] },
    { trainNumber: '22537', trainName: 'Kushinagar SF Express', category: 'Superfast', departureSlot: '01:25', durationMinutes: 1360, distanceKm: 1353, baseFare: 1620, defaultClass: '3A', classes: ['3A', '2A'], daysOfWeek: 'Daily', platform: '2', punctuality: 88, stops: ['CNB', 'VGLJ', 'BPL', 'KYN', 'THN', 'MMCT'] },
    { trainNumber: '12104', trainName: 'LTT Superfast Express', category: 'Superfast', departureSlot: '17:50', durationMinutes: 1410, distanceKm: 1353, baseFare: 1590, defaultClass: '3A', classes: ['3A', '2A'], daysOfWeek: 'Wed / Sat', platform: '6', punctuality: 89, stops: ['CNB', 'VGLJ', 'BPL', 'KYN', 'DR', 'MMCT'] },
  ],
  'MMCT-CNB': [
    { trainNumber: '12534', trainName: 'Pushpak Express', category: 'Superfast', departureSlot: '08:25', durationMinutes: 1320, distanceKm: 1353, baseFare: 1680, defaultClass: '3A', classes: ['3A', '2A', '1A'], daysOfWeek: 'Daily', platform: '5', punctuality: 91, stops: ['MMCT', 'KYN', 'BPL', 'VGLJ', 'CNB'] },
    { trainNumber: '22538', trainName: 'Kushinagar SF Express', category: 'Superfast', departureSlot: '00:35', durationMinutes: 1380, distanceKm: 1353, baseFare: 1620, defaultClass: '3A', classes: ['3A', '2A'], daysOfWeek: 'Daily', platform: '3', punctuality: 88, stops: ['MMCT', 'THN', 'KYN', 'BPL', 'VGLJ', 'CNB'] },
  ],
};

// Real-world city metro lines connected to each railway station
const METRO_LINES = {
  NDLS: [
    { lineCode: 'DMRC-YLW', lineName: 'Yellow Line', network: 'Delhi Metro (DMRC)', color: '#eab308', from: 'New Delhi', to: 'HUDA City Centre / Samaypur Badli', stops: ['New Delhi', 'Rajiv Chowk', 'Central Secretariat', 'Hauz Khas', 'Millennium City'], headwayMinutes: 3, fareAmount: 60, travelMinutes: 28, gateLane: 'Gate 2 · Yellow Line Platform 1/2' },
    { lineCode: 'DMRC-AEX', lineName: 'Airport Express', network: 'Delhi Metro (DMRC)', color: '#f97316', from: 'New Delhi', to: 'IGI Airport T3 / Dwarka Sec-21', stops: ['New Delhi', 'Shivaji Stadium', 'Dhaula Kuan', 'Delhi Aerocity', 'IGI Airport T3'], headwayMinutes: 10, fareAmount: 60, travelMinutes: 19, gateLane: 'Gate 5 · Orange Express Concourse' },
  ],
  AGC: [
    { lineCode: 'UPMRC-AGR1', lineName: 'Agra Metro Line 1 (Yellow)', network: 'Agra Metro (UPMRC)', color: '#eab308', from: 'Agra Cantt Feeder', to: 'Taj East Gate', stops: ['Agra Cantt', 'Mankameshwar', 'Jama Masjid', 'Taj Mahal', 'Taj East Gate'], headwayMinutes: 6, fareAmount: 60, travelMinutes: 18, gateLane: 'Turnstile M1–M4 · East Plaza' },
    { lineCode: 'UPMRC-AGR2', lineName: 'Agra Heritage Shuttle', network: 'Agra Metro (UPMRC)', color: '#14b8a6', from: 'Agra Cantt', to: 'Agra Fort / Sikandra', stops: ['Agra Cantt', 'Sadar Bazar', 'Agra Fort', 'Raja Ki Mandi'], headwayMinutes: 8, fareAmount: 40, travelMinutes: 14, gateLane: 'Turnstile M5 · Heritage Exit' },
  ],
  JAI: [
    { lineCode: 'JMRC-PNK', lineName: 'Pink Line', network: 'Jaipur Metro (JMRC)', color: '#ec4899', from: 'Railway Station', to: 'Badi Chaupar / Mansarovar', stops: ['Mansarovar', 'Civil Lines', 'Railway Station', 'Sindhi Camp', 'Chandpole', 'Badi Chaupar'], headwayMinutes: 7, fareAmount: 30, travelMinutes: 16, gateLane: 'Gate 1 · Pink Line Concourse' },
  ],
  BPL: [
    { lineCode: 'BMRCL-BPL-OR', lineName: 'Orange Priority Line', network: 'Bhopal Metro', color: '#f97316', from: 'Bhopal Jn', to: 'AIIMS / Subhash Nagar', stops: ['Subhash Nagar', 'Kendriya Vidyalaya', 'Rani Kamalapati', 'AIIMS'], headwayMinutes: 10, fareAmount: 35, travelMinutes: 15, gateLane: 'Gate A · Priority Concourse' },
  ],
  LKO: [
    { lineCode: 'UPMRC-LKO-RED', lineName: 'Red Line (N–S)', network: 'Lucknow Metro (UPMRC)', color: '#ef4444', from: 'Charbagh', to: 'CCS Airport / Munshipulia', stops: ['CCS Airport', 'Alambagh', 'Charbagh', 'Hazratganj', 'Munshipulia'], headwayMinutes: 5, fareAmount: 40, travelMinutes: 22, gateLane: 'Gate 3 · North-South Line' },
  ],
  CNB: [
    { lineCode: 'UPMRC-CNB-OR', lineName: 'Orange Line', network: 'Kanpur Metro (UPMRC)', color: '#f97316', from: 'Kanpur Central', to: 'IIT Kanpur / Motijheel', stops: ['Kanpur Central', 'Naveen Market', 'Motijheel', 'Gurudev', 'IIT Kanpur'], headwayMinutes: 8, fareAmount: 35, travelMinutes: 20, gateLane: 'Gate 1 · Elevated Concourse' },
  ],
  VNS: [
    { lineCode: 'VNS-ROP', lineName: 'Kashi Ropeway & Feeder', network: 'Varanasi Rapid Transit', color: '#0ea5e9', from: 'Varanasi Cantt', to: 'Godowlia / Vishwanath', stops: ['Varanasi Cantt', 'Vidyapeeth', 'Rathyatra', 'Girja Ghar', 'Godowlia'], headwayMinutes: 4, fareAmount: 45, travelMinutes: 16, gateLane: 'Cantt Terminal · Bay 2' },
  ],
  MMCT: [
    { lineCode: 'MMRDA-L3', lineName: 'Aqua Line 3', network: 'Mumbai Metro', color: '#06b6d4', from: 'Mumbai Central', to: 'BKC / Cuffe Parade', stops: ['Cuffe Parade', 'Churchgate', 'Mumbai Central', 'Worli', 'BKC', 'SEEPZ'], headwayMinutes: 4, fareAmount: 50, travelMinutes: 24, gateLane: 'Underground Plaza · Exit C' },
    { lineCode: 'MMRDA-L1', lineName: 'Blue Line 1 (Link)', network: 'Mumbai Metro', color: '#3b82f6', from: 'Andheri West', to: 'Ghatkopar', stops: ['Versova', 'Andheri', 'Western Express', 'Saki Naka', 'Ghatkopar'], headwayMinutes: 4, fareAmount: 40, travelMinutes: 21, gateLane: 'Western Link Skywalk' },
  ],
  PUNE: [
    { lineCode: 'PUNE-AQ', lineName: 'Aqua Line', network: 'Pune Metro (Maha Metro)', color: '#06b6d4', from: 'Pune Railway Station', to: 'Vanaz / Ramwadi', stops: ['Vanaz', 'Deccan Gymkhana', 'Civil Court', 'Pune Station', 'Kalyani Nagar', 'Ramwadi'], headwayMinutes: 7, fareAmount: 35, travelMinutes: 18, gateLane: 'Skywalk Gate 2' },
  ],
  ADI: [
    { lineCode: 'GMRC-RED', lineName: 'Blue & Red Line', network: 'Ahmedabad Metro (GMRC)', color: '#2563eb', from: 'Kalupur (ADI)', to: 'Thaltej / Motera Stadium', stops: ['Vastral Gam', 'Kalupur', 'Old High Court', 'Stadium', 'Thaltej'], headwayMinutes: 8, fareAmount: 30, travelMinutes: 19, gateLane: 'Kalupur Underground Gate B' },
  ],
  SBC: [
    { lineCode: 'BMRCL-PUR', lineName: 'Purple Line', network: 'Namma Metro (BMRCL)', color: '#9333ea', from: 'Majestic (SBC)', to: 'MG Road / Whitefield', stops: ['Kengeri', 'Majestic', 'MG Road', 'Indiranagar', 'Whitefield'], headwayMinutes: 4, fareAmount: 50, travelMinutes: 25, gateLane: 'Majestic Interchange Gate C' },
    { lineCode: 'BMRCL-GRN', lineName: 'Green Line', network: 'Namma Metro (BMRCL)', color: '#16a34a', from: 'Majestic (SBC)', to: 'Yelachenahalli / Nagasandra', stops: ['Nagasandra', 'Yeshwantpur', 'Majestic', 'National College', 'Silk Institute'], headwayMinutes: 5, fareAmount: 45, travelMinutes: 22, gateLane: 'Green Platform 3/4' },
  ],
  MAS: [
    { lineCode: 'CMRL-BLU', lineName: 'Blue Line', network: 'Chennai Metro (CMRL)', color: '#2563eb', from: 'Puratchi Thalaivar Central', to: 'Chennai Airport', stops: ['Wimco Nagar', 'Central', 'LIC', 'Guindy', 'Chennai Airport'], headwayMinutes: 5, fareAmount: 50, travelMinutes: 30, gateLane: 'Central Underground Concourse' },
  ],
  HYB: [
    { lineCode: 'HMRL-RED', lineName: 'Red Line', network: 'Hyderabad Metro (HMRL)', color: '#dc2626', from: 'Nampally (HYB)', to: 'LB Nagar / Miyapur', stops: ['Miyapur', 'Ameerpet', 'Nampally', 'MG Bus Station', 'LB Nagar'], headwayMinutes: 5, fareAmount: 45, travelMinutes: 23, gateLane: 'Nampally Skywalk Gate 1' },
  ],
  HWH: [
    { lineCode: 'KOL-GRN', lineName: 'Green Line (Underwater)', network: 'Kolkata Metro', color: '#16a34a', from: 'Howrah Maidan', to: 'Esplanade / Salt Lake Sector V', stops: ['Howrah Maidan', 'Howrah', 'Mahakaran', 'Esplanade', 'Sealdah', 'Sector V'], headwayMinutes: 6, fareAmount: 30, travelMinutes: 17, gateLane: 'Subway Gate 4 · East-West Metro' },
  ],
};

// Uber-style EV ride tiers (default `ev_sedan` stays ₹240 base fare for QA-02 compatibility)
const EV_CAB_TIERS = {
  ev_auto: { tier: 'ev_auto', label: 'EV Auto', subtitle: '3 seats · Quick hop', baseFare: 120, capacity: 3, vehicleType: 'Electric Auto', baseEtaMin: 2, batteryMin: 72 },
  ev_mini: { tier: 'ev_mini', label: 'EV Mini', subtitle: '4 seats · Compact AC', baseFare: 180, capacity: 4, vehicleType: 'Tata Tiago EV', baseEtaMin: 3, batteryMin: 78 },
  ev_sedan: { tier: 'ev_sedan', label: 'EV Sedan', subtitle: '4 seats · Comfort AC', baseFare: 240, capacity: 4, vehicleType: 'Tigor / BluSmart EV', baseEtaMin: 4, batteryMin: 84 },
  ev_xl: { tier: 'ev_xl', label: 'EV XL SUV', subtitle: '6 seats · Extra luggage', baseFare: 360, capacity: 6, vehicleType: 'BYD eMAX 7 / ZS EV', baseEtaMin: 6, batteryMin: 88 },
};

const DRIVER_POOL = [
  { name: 'Vikram Rao', rating: 4.9, trips: 1840 },
  { name: 'Anita Desai', rating: 4.95, trips: 2310 },
  { name: 'Karan Gill', rating: 4.82, trips: 980 },
  { name: 'Neha Kapoor', rating: 4.91, trips: 1520 },
  { name: 'Rohan Kulkarni', rating: 4.87, trips: 1240 },
  { name: 'Meera Iyer', rating: 4.94, trips: 2050 },
];

// Deterministic hash integer from string seed
function hashInt(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// 15-second live tick bucket so values shift smoothly like a real-time feed
function getLiveBucket(nowMs = Date.now(), windowMs = 15000) {
  return Math.floor(nowMs / windowMs);
}

// Deterministic IST peak-hour surge multiplier (authoritative server-side)
// For backwards-compatible default `ev_sedan` when `applySurge=false`, returns 1.0
function getSurgeMultiplier(dateObj = new Date()) {
  // Convert UTC to IST (UTC+5:30)
  const istMinutes = (dateObj.getUTCHours() * 60 + dateObj.getUTCMinutes() + 330) % 1440;
  const istHour = Math.floor(istMinutes / 60);
  if ((istHour >= 8 && istHour <= 10) || (istHour >= 17 && istHour <= 20)) return 1.15;
  if (istHour >= 22 || istHour <= 5) return 1.1;
  return 1.0;
}

function getStationMeta(code) {
  const upper = String(code || '').toUpperCase();
  return (
    STATIONS[upper] || {
      code: upper,
      name: `${upper} Station`,
      city: upper,
      state: 'India',
      metroNetwork: 'City Metro Feeder',
    }
  );
}

function buildIstDate(travelDate, slot = '06:30') {
  const isoDay =
    typeof travelDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(travelDate.trim())
      ? travelDate.trim().slice(0, 10)
      : new Date(travelDate).toISOString().slice(0, 10);
  const [hRaw, mRaw] = String(slot || '06:30').split(':').map(Number);
  const hh = String(Number.isFinite(hRaw) ? hRaw : 6).padStart(2, '0');
  const mm = String(Number.isFinite(mRaw) ? mRaw : 30).padStart(2, '0');
  return new Date(`${isoDay}T${hh}:${mm}:00+05:30`);
}

function haversineRailKm(origin, destination) {
  const a = getStationCoords(origin);
  const b = getStationCoords(destination);
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  const straightKm = 2 * R * Math.asin(Math.sqrt(s));
  // Indian rail track distance averages ~1.22x straight-line distance
  return Math.max(80, Math.round(straightKm * 1.22));
}

function getCorridorTrains(origin, destination) {
  const upperOrigin = String(origin).toUpperCase();
  const upperDest = String(destination).toUpperCase();
  const key = `${upperOrigin}-${upperDest}`;
  if (TRAIN_CORRIDORS[key]) return TRAIN_CORRIDORS[key];

  // Realistic fallback computed from actual GPS coordinates (Haversine)
  const distanceKm = haversineRailKm(upperOrigin, upperDest);
  const isLongHaul = distanceKm > 450;
  const sfDuration = Math.max(90, Math.round((distanceKm / 68) * 60));
  const fastDuration = Math.max(75, Math.round((distanceKm / 78) * 60));
  const sfFare = Math.max(450, Math.round((distanceKm * 1.35) / 10) * 10);
  const fastFare = Math.max(600, Math.round((distanceKm * 1.75) / 10) * 10);

  if (isLongHaul) {
    return [
      { trainNumber: '12005', trainName: `${upperOrigin}-${upperDest} Superfast`, category: 'Superfast', departureSlot: '06:30', durationMinutes: sfDuration, distanceKm, baseFare: sfFare, defaultClass: '3A', classes: ['3A', '2A', '1A'], daysOfWeek: 'Daily', platform: '2', punctuality: 90, stops: [upperOrigin, upperDest] },
      { trainNumber: '22001', trainName: `${upperOrigin}-${upperDest} Duronto`, category: 'Duronto', departureSlot: '15:10', durationMinutes: fastDuration, distanceKm, baseFare: fastFare, defaultClass: '3A', classes: ['3A', '2A', '1A'], daysOfWeek: 'Daily', platform: '4', punctuality: 93, stops: [upperOrigin, upperDest] },
      { trainNumber: '12015', trainName: `${upperOrigin}-${upperDest} Night SF`, category: 'Express', departureSlot: '21:15', durationMinutes: Math.round(sfDuration * 1.08), distanceKm, baseFare: Math.max(420, Math.round((sfFare * 0.92) / 10) * 10), defaultClass: '3A', classes: ['3A', '2A'], daysOfWeek: 'Daily', platform: '1', punctuality: 88, stops: [upperOrigin, upperDest] },
    ];
  }

  return [
    { trainNumber: '22001', trainName: `${upperOrigin}-${upperDest} Vande Express`, category: 'Vande Bharat', departureSlot: '06:30', durationMinutes: fastDuration, distanceKm, baseFare: fastFare, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '2', punctuality: 95, stops: [upperOrigin, upperDest] },
    { trainNumber: '12005', trainName: `${upperOrigin}-${upperDest} Shatabdi`, category: 'Shatabdi', departureSlot: '09:45', durationMinutes: Math.round(fastDuration * 1.08), distanceKm, baseFare: sfFare, defaultClass: 'CC', classes: ['CC', 'EC'], daysOfWeek: 'Daily', platform: '4', punctuality: 93, stops: [upperOrigin, upperDest] },
    { trainNumber: '12009', trainName: `${upperOrigin}-${upperDest} Intercity SF`, category: 'Superfast', departureSlot: '15:10', durationMinutes: sfDuration, distanceKm, baseFare: Math.max(380, Math.round((sfFare * 0.85) / 10) * 10), defaultClass: 'CC', classes: ['CC', '3A', '2A'], daysOfWeek: 'Daily', platform: '6', punctuality: 90, stops: [upperOrigin, upperDest] },
  ];
}

// Official city metro portals & distance-slab fare ranges
const METRO_OFFICIAL_PORTALS = {
  NDLS: { officialUrl: 'https://www.delhimetrorail.com', fareSlab: 'DMRC official slab ₹10–₹60 · 0% GST' },
  AGC: { officialUrl: 'https://www.upmetrorail.com', fareSlab: 'UPMRC Agra slab ₹10–₹60 · 0% GST' },
  JAI: { officialUrl: 'https://transport.rajasthan.gov.in/jmrc', fareSlab: 'JMRC slab ₹10–₹30 · 0% GST' },
  BPL: { officialUrl: 'https://www.mpmetrorail.com', fareSlab: 'MPMRC slab ₹10–₹40 · 0% GST' },
  LKO: { officialUrl: 'https://www.upmetrorail.com', fareSlab: 'UPMRC Lucknow slab ₹10–₹60 · 0% GST' },
  CNB: { officialUrl: 'https://www.upmetrorail.com', fareSlab: 'UPMRC Kanpur slab ₹10–₹40 · 0% GST' },
  VNS: { officialUrl: 'https://varanasismartcity.gov.in', fareSlab: 'Feeder pass ₹20–₹45 · 0% GST' },
  MMCT: { officialUrl: 'https://www.mmrcl.com', fareSlab: 'Mumbai Metro slab ₹10–₹70 · 0% GST' },
  PUNE: { officialUrl: 'https://www.punemetrorail.org', fareSlab: 'Pune Metro slab ₹10–₹35 · 0% GST' },
  ADI: { officialUrl: 'https://www.gujaratmetrorail.com', fareSlab: 'GMRC slab ₹5–₹30 · 0% GST' },
  SBC: { officialUrl: 'https://english.bmrc.co.in', fareSlab: 'Namma Metro slab ₹10–₹60 · 0% GST' },
  MAS: { officialUrl: 'https://chennaimetrorail.org', fareSlab: 'CMRL slab ₹10–₹50 · 0% GST' },
  HYB: { officialUrl: 'https://www.ltmetro.com', fareSlab: 'HMRL slab ₹10–₹60 · 0% GST' },
  HWH: { officialUrl: 'https://mtp.indianrailways.gov.in', fareSlab: 'Kolkata Metro slab ₹5–₹30 · 0% GST' },
};

function buildMetroDeepLinks(stationCode, line) {
  const upper = String(stationCode || '').toUpperCase();
  const coords = getStationCoords(upper);
  const portal = METRO_OFFICIAL_PORTALS[upper] || {
    officialUrl: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${upper} Metro Station India`),
    fareSlab: 'City metro standard zone fare · 0% GST',
  };
  const destName = line?.stops?.[line.stops.length - 1] || line?.to || `${upper} Metro`;
  return {
    googleMapsTransitUrl: `https://www.google.com/maps/dir/?api=1&origin=${coords.lat},${coords.lng}&destination=${encodeURIComponent(`${destName} Metro Station`)}&travelmode=transit`,
    officialPortalUrl: portal.officialUrl,
    osmStationUrl: `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=16/${coords.lat}/${coords.lng}`,
    fareSlab: portal.fareSlab,
    passType: 'Open-Entry 24h QR Pass',
  };
}

function buildEvCabDeepLinks(stationCode, direction = 'first_mile') {
  const upper = String(stationCode || '').toUpperCase();
  const coords = getStationCoords(upper);
  const nick = encodeURIComponent(`${coords.name} (${upper}) Station`);
  const isLastMile = direction === 'last_mile';

  const uberDeepLink = isLastMile
    ? `https://m.uber.com/ul/?action=setPickup&pickup[latitude]=${coords.lat}&pickup[longitude]=${coords.lng}&pickup[nickname]=${nick}`
    : `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${coords.lat}&dropoff[longitude]=${coords.lng}&dropoff[nickname]=${nick}`;

  const googleMapsUrl = isLastMile
    ? `https://www.google.com/maps/dir/?api=1&origin=${coords.lat},${coords.lng}&travelmode=driving`
    : `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}&travelmode=driving`;

  return {
    uberDeepLink,
    googleMapsUrl,
    bookingModel: 'Fixed-Rate Partner EV Transfer',
    zoneSummary: 'Flat-zone rate (up to 10 km) · Auto-shifts on RailRadar delays',
  };
}

function getMetroLinesForStation(stationCode) {
  const upper = String(stationCode || '').toUpperCase();
  if (METRO_LINES[upper]) return METRO_LINES[upper];
  return [
    {
      lineCode: `${upper}-MTR1`,
      lineName: `${upper} Feeder Metro Line 1`,
      network: `${upper} City Metro`,
      color: '#0284c7',
      from: `${upper} Station`,
      to: 'City Centre Hub',
      stops: [`${upper} Station`, 'Central Square', 'City Centre Hub'],
      headwayMinutes: 6,
      fareAmount: 60,
      travelMinutes: 18,
      gateLane: 'Turnstile M1–M4',
    },
  ];
}

function computeRailFare(train, seatClassCode) {
  const cls = TRAIN_CLASSES[seatClassCode] || TRAIN_CLASSES[train.defaultClass] || TRAIN_CLASSES.CC;
  const defaultCls = TRAIN_CLASSES[train.defaultClass] || TRAIN_CLASSES.CC;
  const ratio = cls.multiplier / defaultCls.multiplier;
  return Math.round((train.baseFare * ratio) / 10) * 10;
}

function computeSeatAvailability(trainNumber, seatClassCode, travelDate, nowMs = Date.now()) {
  const bucket = getLiveBucket(nowMs, 15000);
  const seed = hashInt(`${trainNumber}-${seatClassCode}-${String(travelDate).slice(0, 10)}`);
  const drift = bucket % 5;
  const roll = (seed + drift) % 100;

  if (roll < 62) {
    const seats = Math.max(4, 12 + ((seed + drift * 3) % 68));
    return { status: 'AVL', label: `AVAILABLE-${seats}`, seatsLeft: seats, confirmProbability: 99, tone: 'available' };
  }
  if (roll < 82) {
    const rac = 1 + ((seed + drift) % 18);
    return { status: 'RAC', label: `RAC ${rac}`, seatsLeft: 0, confirmProbability: 91 - (rac % 8), tone: 'rac' };
  }
  const wl = 1 + ((seed + drift) % 14);
  return { status: 'WL', label: `GNWL ${wl}`, seatsLeft: 0, confirmProbability: Math.max(58, 88 - wl * 2), tone: 'waitlist' };
}

function computeMetroLiveSnapshot(line, nowMs = Date.now()) {
  const totalSec = line.headwayMinutes * 60;
  const offsetSec = hashInt(line.lineCode) % totalSec;
  const remainingSec = totalSec - ((Math.floor(nowMs / 1000) + offsetSec) % totalSec);
  const nextTrainMinutes = Math.max(1, Math.ceil(remainingSec / 60));
  const crowdLevels = ['Low', 'Moderate', 'Busy'];
  const crowdLevel = crowdLevels[(hashInt(line.lineCode) + Math.floor(nowMs / 60000)) % crowdLevels.length];
  return {
    nextTrainMinutes,
    nextTrainSeconds: remainingSec,
    headwayMinutes: line.headwayMinutes,
    crowdLevel,
    lineStatus: 'ON_TIME',
    updatedAt: new Date(nowMs).toISOString(),
  };
}

function computeEvCabLiveSnapshot(stationCode, tierKey, scheduledTimeIso, nowMs = Date.now()) {
  const tier = EV_CAB_TIERS[tierKey] || EV_CAB_TIERS.ev_sedan;
  const bucket = getLiveBucket(nowMs, 15000);
  const seed = hashInt(`${stationCode}-${tier.tier}-${bucket}`);
  const etaMinutes = Math.max(1, tier.baseEtaMin + (seed % 4));
  const nearbyDrivers = 2 + (seed % 7);
  const batteryPercent = tier.batteryMin + (seed % 14);
  const surgeMultiplier = getSurgeMultiplier(new Date(scheduledTimeIso || nowMs));
  const driver = DRIVER_POOL[seed % DRIVER_POOL.length];

  return {
    etaMinutes,
    nearbyDrivers,
    batteryPercent: Math.min(99, batteryPercent),
    surgeMultiplier,
    surgeLabel: surgeMultiplier > 1 ? `${surgeMultiplier}x Peak` : 'No Surge',
    driverPreview: driver,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

// Real-world GPS coordinates (latitude, longitude) for all hubs & intermediate stops
const STATION_COORDS = {
  NDLS: { name: 'New Delhi', lat: 28.6429, lng: 77.2195 },
  NZM: { name: 'Hazrat Nizamuddin', lat: 28.5877, lng: 77.251 },
  FDB: { name: 'Faridabad', lat: 28.4089, lng: 77.3178 },
  MTJ: { name: 'Mathura Jn', lat: 27.4924, lng: 77.6737 },
  AGC: { name: 'Agra Cantt', lat: 27.1591, lng: 77.9912 },
  GWL: { name: 'Gwalior Jn', lat: 26.2156, lng: 78.1812 },
  VGLJ: { name: 'Virangana Lakshmibai Jhansi', lat: 25.4426, lng: 78.5556 },
  BPL: { name: 'Bhopal Jn', lat: 23.2687, lng: 77.4126 },
  DEC: { name: 'Delhi Cantt', lat: 28.6105, lng: 77.1292 },
  GGN: { name: 'Gurugram', lat: 28.4946, lng: 77.0112 },
  RE: { name: 'Rewari Jn', lat: 28.198, lng: 76.6184 },
  AWR: { name: 'Alwar Jn', lat: 27.5529, lng: 76.6346 },
  JAI: { name: 'Jaipur Jn', lat: 26.9196, lng: 75.7878 },
  GZB: { name: 'Ghaziabad Jn', lat: 28.6512, lng: 77.4292 },
  ALJN: { name: 'Aligarh Jn', lat: 27.8974, lng: 78.088 },
  CNB: { name: 'Kanpur Central', lat: 26.4539, lng: 80.351 },
  LKO: { name: 'Lucknow Charbagh', lat: 26.8318, lng: 80.9191 },
  MB: { name: 'Moradabad Jn', lat: 28.8286, lng: 78.7733 },
  BE: { name: 'Bareilly Jn', lat: 28.3489, lng: 79.4152 },
  PRYJ: { name: 'Prayagraj Jn', lat: 25.4461, lng: 81.8294 },
  VNS: { name: 'Varanasi Jn', lat: 25.3268, lng: 82.9862 },
  MMCT: { name: 'Mumbai Central', lat: 18.969, lng: 72.8194 },
  DR: { name: 'Dadar', lat: 19.0178, lng: 72.8432 },
  THN: { name: 'Thane', lat: 19.186, lng: 72.9759 },
  KYN: { name: 'Kalyan Jn', lat: 19.2354, lng: 73.1305 },
  KJT: { name: 'Karjat Jn', lat: 18.9102, lng: 73.3204 },
  LNL: { name: 'Lonavala', lat: 18.7481, lng: 73.4072 },
  PUNE: { name: 'Pune Jn', lat: 18.5289, lng: 73.8744 },
  BVI: { name: 'Borivali', lat: 19.2291, lng: 72.8573 },
  VAPI: { name: 'Vapi', lat: 20.3716, lng: 72.9051 },
  ST: { name: 'Surat', lat: 21.2049, lng: 72.8407 },
  BRC: { name: 'Vadodara Jn', lat: 22.3106, lng: 73.1812 },
  ADI: { name: 'Ahmedabad Jn', lat: 23.0267, lng: 72.6011 },
  SBC: { name: 'KSR Bengaluru', lat: 12.9781, lng: 77.5696 },
  BNC: { name: 'Bengaluru Cantt', lat: 12.9935, lng: 77.598 },
  KJM: { name: 'Krishnarajapuram', lat: 13.0005, lng: 77.6762 },
  JTJ: { name: 'Jolarpettai Jn', lat: 12.5691, lng: 78.5734 },
  KPD: { name: 'Katpadi Jn', lat: 12.9718, lng: 79.1384 },
  AJJ: { name: 'Arakkonam Jn', lat: 13.0815, lng: 79.6695 },
  MAS: { name: 'MGR Chennai Central', lat: 13.0827, lng: 80.2755 },
  HYB: { name: 'Hyderabad Deccan', lat: 17.3924, lng: 78.4673 },
  KCG: { name: 'Kacheguda', lat: 17.3901, lng: 78.4998 },
  MBNR: { name: 'Mahbubnagar', lat: 16.7488, lng: 78.0035 },
  KRNT: { name: 'Kurnool City', lat: 15.8281, lng: 78.0373 },
  DMM: { name: 'Dharmavaram Jn', lat: 14.4137, lng: 77.7219 },
  ATP: { name: 'Anantapur', lat: 14.6819, lng: 77.6006 },
  HWH: { name: 'Howrah Jn', lat: 22.5839, lng: 88.3426 },
  BWN: { name: 'Barddhaman Jn', lat: 23.2504, lng: 87.8698 },
  ASN: { name: 'Asansol Jn', lat: 23.6889, lng: 86.9746 },
  DHN: { name: 'Dhanbad Jn', lat: 23.7916, lng: 86.429 },
  MDP: { name: 'Madhupur Jn', lat: 24.2623, lng: 86.6476 },
  PNBE: { name: 'Patna Jn', lat: 25.6032, lng: 85.1376 },
  GAYA: { name: 'Gaya Jn', lat: 24.8034, lng: 84.9994 },
};

function getStationCoords(code) {
  const upper = String(code || '').toUpperCase();
  if (STATION_COORDS[upper]) return { code: upper, ...STATION_COORDS[upper] };
  return { code: upper, name: `${upper} Station`, lat: 22.9734, lng: 78.6569 };
}

function computeBearingDeg(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

function computeTrainLiveLocation({
  trainNumber = 'HSR',
  trainName = 'Express',
  stops = [],
  scheduledTimeMs,
  arrivalTimeMs,
  durationMinutes = 120,
  distanceKm = 210,
  delayMinutes = 0,
  status = 'confirmed',
  platform = '1',
  simulateContinuous = false,
  nowMs = Date.now(),
}) {
  const stopCodes = Array.isArray(stops) && stops.length >= 2 ? stops : ['NDLS', 'AGC'];
  const stopCoords = stopCodes.map((code) => getStationCoords(code));
  const totalDurMs = Math.max((arrivalTimeMs - scheduledTimeMs) || durationMinutes * 60000, 60000);

  let progressRatio = 0;
  let stage = 'ON_TIME';

  if (status === 'cancelled') {
    progressRatio = 0;
    stage = 'CANCELLED';
  } else if (simulateContinuous) {
    // Cycle continuously every 18 minutes per train so the radar always moves smoothly
    const cycleMs = 18 * 60 * 1000;
    const offsetMs = hashInt(`${trainNumber}-${stopCodes.join('')}`) % cycleMs;
    progressRatio = ((nowMs + offsetMs) % cycleMs) / cycleMs;
    stage = 'EN_ROUTE';
  } else if (nowMs >= scheduledTimeMs && nowMs <= arrivalTimeMs) {
    progressRatio = (nowMs - scheduledTimeMs) / totalDurMs;
    stage = 'EN_ROUTE';
  } else if (nowMs > arrivalTimeMs) {
    progressRatio = 1;
    stage = 'ARRIVED';
  } else if (status === 'validated') {
    progressRatio = Math.min(0.95, 0.15 + ((Math.floor(nowMs / 5000) % 20) * 0.03));
    stage = 'EN_ROUTE';
  } else {
    const minsToDepart = Math.max(0, Math.round((scheduledTimeMs - nowMs) / 60000));
    stage = minsToDepart <= 45 ? 'BOARDING_SOON' : 'ON_TIME';
    progressRatio = 0;
  }

  const segCount = stopCoords.length - 1;
  const scaled = Math.min(segCount - 0.0001, Math.max(0, progressRatio * segCount));
  const segIndex = progressRatio >= 1 ? segCount - 1 : Math.floor(scaled);
  const segT = progressRatio >= 1 ? 1 : scaled - segIndex;

  const fromStop = stopCoords[segIndex];
  const toStop = stopCoords[Math.min(segCount, segIndex + 1)];

  const lat = Number((fromStop.lat + (toStop.lat - fromStop.lat) * segT).toFixed(5));
  const lng = Number((fromStop.lng + (toStop.lng - fromStop.lng) * segT).toFixed(5));
  const heading = computeBearingDeg(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng);
  const progressPercent = Math.round(progressRatio * 100);
  const distanceCoveredKm = Math.round(distanceKm * progressRatio);
  const distanceRemainingKm = Math.max(0, distanceKm - distanceCoveredKm);
  const speedKmph =
    stage === 'EN_ROUTE'
      ? Math.round(96 + ((hashInt(`${trainNumber}-${Math.floor(nowMs / 5000)}`) % 38)))
      : 0;

  const stopTimeline = stopCoords.map((sc, idx) => {
    const frac = segCount > 0 ? idx / segCount : 0;
    const stopEtaMs = scheduledTimeMs + totalDurMs * frac + delayMinutes * 60000;
    const stopStatus =
      progressRatio >= 1 || idx < segIndex
        ? 'PASSED'
        : idx === segIndex && progressRatio < 1
        ? stage === 'EN_ROUTE'
          ? 'CURRENT'
          : 'UPCOMING'
        : 'UPCOMING';
    return {
      code: sc.code,
      name: sc.name,
      lat: sc.lat,
      lng: sc.lng,
      eta: new Date(stopEtaMs).toISOString(),
      status: idx === 0 && stage === 'ON_TIME' ? 'CURRENT' : stopStatus,
      distanceKm: Math.round(distanceKm * frac),
      platform: idx === 0 ? String(platform) : String(1 + (hashInt(`${trainNumber}-${sc.code}`) % 8)),
    };
  });

  const liveMessage =
    stage === 'CANCELLED'
      ? 'Train leg cancelled.'
      : stage === 'ARRIVED'
      ? `Arrived at ${toStop.name} (${toStop.code}).`
      : stage === 'EN_ROUTE'
      ? `Between ${fromStop.name} (${fromStop.code}) and ${toStop.name} (${toStop.code}) · ${speedKmph} km/h · ${distanceRemainingKm} km left`
      : stage === 'BOARDING_SOON'
      ? `Boarding soon at ${fromStop.name} (${fromStop.code}), Platform ${platform}.`
      : `At origin ${fromStop.name} (${fromStop.code}), Platform ${platform} · On time.`;

  return {
    trainNumber,
    trainName,
    stage,
    lat,
    lng,
    heading,
    speedKmph,
    progressPercent,
    distanceKm,
    distanceCoveredKm,
    distanceRemainingKm,
    currentStation: fromStop.code,
    currentStationName: fromStop.name,
    nextStation: toStop.code,
    nextStationName: toStop.name,
    stops: stopCodes,
    stopTimeline,
    platform: String(platform),
    delayMinutes,
    liveMessage,
    etaArrival: new Date(arrivalTimeMs + delayMinutes * 60000).toISOString(),
  };
}

function getLiveTrainFleet(search = '', nowMs = Date.now()) {
  const seen = new Set();
  const q = String(search || '').trim().toLowerCase();
  const fleet = [];
  const todayBase = new Date(nowMs);

  for (const [corridorKey, trains] of Object.entries(TRAIN_CORRIDORS)) {
    const [origin, destination] = corridorKey.split('-');
    for (const train of trains) {
      const uniqueKey = `${train.trainNumber}-${corridorKey}`;
      if (seen.has(uniqueKey)) continue;
      seen.add(uniqueKey);

      if (q) {
        const hay = `${train.trainNumber} ${train.trainName} ${origin} ${destination} ${train.category} ${train.stops.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const [h, m] = train.departureSlot.split(':').map(Number);
      const dep = new Date(todayBase);
      dep.setHours(h, m, 0, 0);
      const arr = new Date(dep.getTime() + train.durationMinutes * 60000);
      const loc = computeTrainLiveLocation({
        trainNumber: train.trainNumber,
        trainName: train.trainName,
        stops: train.stops,
        scheduledTimeMs: dep.getTime(),
        arrivalTimeMs: arr.getTime(),
        durationMinutes: train.durationMinutes,
        distanceKm: train.distanceKm,
        delayMinutes: (hashInt(train.trainNumber) % 7 === 0 ? 12 : 0),
        platform: train.platform,
        simulateContinuous: true,
        nowMs,
      });

      fleet.push({
        corridor: corridorKey,
        origin,
        originName: getStationCoords(origin).name,
        destination,
        destinationName: getStationCoords(destination).name,
        category: train.category,
        departureSlot: train.departureSlot,
        durationMinutes: train.durationMinutes,
        punctuality: train.punctuality,
        ...loc,
      });
    }
  }

  return fleet;
}

module.exports = {
  STATIONS,
  STATION_COORDS,
  TRAIN_CLASSES,
  TRAIN_CORRIDORS,
  METRO_LINES,
  EV_CAB_TIERS,
  DRIVER_POOL,
  getLiveBucket,
  getSurgeMultiplier,
  getStationMeta,
  getStationCoords,
  buildIstDate,
  haversineRailKm,
  getCorridorTrains,
  getMetroLinesForStation,
  buildMetroDeepLinks,
  buildEvCabDeepLinks,
  computeRailFare,
  computeSeatAvailability,
  computeMetroLiveSnapshot,
  computeEvCabLiveSnapshot,
  computeTrainLiveLocation,
  getLiveTrainFleet,
};
