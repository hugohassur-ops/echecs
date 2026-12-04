// Logique pure des problèmes (partagée serveur / interface / tests).

/** Nouveau classement « problèmes » après une tentative (Elo, facteur K dégressif comme au début d'un compte). */
export function majNote(noteJoueur, noteProbleme, reussi, nbEssais = 0) {
  const attendu = 1 / (1 + 10 ** ((noteProbleme - noteJoueur) / 400));
  const K = nbEssais < 20 ? 40 : nbEssais < 60 ? 28 : 20;
  return Math.round(noteJoueur + K * ((reussi ? 1 : 0) - attendu));
}

/**
 * Le coup joué est-il accepté ?
 * - le coup de la solution (une promotion vers la même case compte même si la pièce diffère : on reprend celle de la solution) ;
 * - ou n'importe quel coup qui donne mat (plusieurs mats possibles, comme sur Lichess).
 */
export function coupAccepte(joue, attendu, donneMat) {
  if (donneMat) return true;
  if (joue === attendu) return true;
  return attendu.length === 5 && joue.slice(0, 4) === attendu.slice(0, 4);
}

/** Nombre de coups à trouver (la première entrée est le coup de l'adversaire). */
export const coupsATrouver = (coups) => Math.floor(coups.length / 2);

export const THEMES = {
  mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5', mate: 'Mat',
  fork: 'Fourchette', pin: 'Clouage', skewer: 'Enfilade', discoveredAttack: 'Attaque à la découverte', doubleCheck: 'Échec double',
  sacrifice: 'Sacrifice', deflection: 'Déviation', attraction: 'Attraction', clearance: 'Dégagement', interference: 'Interception',
  xRayAttack: 'Attaque aux rayons X', zugzwang: 'Zugzwang', hangingPiece: 'Pièce en prise', trappedPiece: 'Pièce piégée',
  backRankMate: 'Mat du couloir', smotheredMate: 'Mat à l’étouffée', anastasiaMate: 'Mat d’Anastasia', arabianMate: 'Mat arabe',
  hookMate: 'Mat du crochet', bodenMate: 'Mat de Boden', doubleBishopMate: 'Mat des deux fous', dovetailMate: 'Mat de la queue d’aronde',
  quietMove: 'Coup tranquille', defensiveMove: 'Coup défensif', advancedPawn: 'Pion avancé', promotion: 'Promotion',
  underPromotion: 'Sous-promotion', enPassant: 'Prise en passant', castling: 'Roque', capturingDefender: 'Élimination du défenseur',
  intermezzo: 'Coup intermédiaire', exposedKing: 'Roi exposé', kingsideAttack: 'Attaque à l’aile roi', queensideAttack: 'Attaque à l’aile dame',
  attackingF2F7: 'Attaque sur f2/f7', crushing: 'Gain décisif', advantage: 'Avantage', equality: 'Égalisation',
  opening: 'Ouverture', middlegame: 'Milieu de partie', endgame: 'Finale', rookEndgame: 'Finale de tours', bishopEndgame: 'Finale de fous',
  pawnEndgame: 'Finale de pions', knightEndgame: 'Finale de cavaliers', queenEndgame: 'Finale de dames', queenRookEndgame: 'Finale dame et tour',
  short: 'Court (2 coups)', long: 'Long (3 coups)', veryLong: 'Très long (4 coups et +)', oneMove: 'Un coup',
  master: 'Partie de maître', masterVsMaster: 'Maître contre maître', superGM: 'Super-GMI',
};

/** Thèmes proposés dans le menu (les plus formateurs à ton niveau). */
export const THEMES_MENU = ['mateIn2', 'mateIn3', 'mateIn4', 'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'sacrifice',
  'deflection', 'attraction', 'hangingPiece', 'trappedPiece', 'capturingDefender', 'backRankMate', 'smotheredMate', 'quietMove',
  'intermezzo', 'clearance', 'interference', 'xRayAttack', 'zugzwang', 'kingsideAttack', 'attackingF2F7', 'advancedPawn', 'promotion',
  'endgame', 'rookEndgame', 'pawnEndgame'];
