# Feuille de route

## Fait (récent)
- Devoirs (règle 80 % QCM / 60 % écrit), série 🔥, classeurs partageables, audio, prononciation 🎙️, fiches de contrôle (Word/CSV), cartes à relier, mode sombre, QCM inversé, historique masqué, choix du mode par l'élève.

## En cours
- [ ] Destinataires des devoirs : une règle commune pour accueil élève, tableau enseignant, Fiches bilan et récompenses ; vérifier toute la classe, élève choisi/non choisi, autre classe, temps et rattachement, duplication, conservation des validations et des exclusions Cartes.
- [x] Réponses hors connexion après mise à jour : format versionné, conversion des anciennes dictées et écoutes avant vérification serveur ; échecs passagers gardés, réponses ajoutées pendant l’envoi préservées. Après huit échecs non réseau, réponse conservée à part, avertissement en fin de devoir et nouvelle tentative au rechargement ; aucun effacement par ancienneté ou limite de quantité. 297 tests passent, dont compatibilité, isolation élève, reprise et enregistrement serveur simulé ; build OK. Aucun essai réel de coupure sur un compte élève, aucune donnée ni validation passée modifiée, non publié.
- [x] Correction verbes : verdict partagé exercice/suivi, type explicite trois cases/dictée ; retours visuels et soumissions vérifiés par tests pour réponses justes/fausses, auxiliaire manquant, ordre incorrect, champs vides et pronom facultatif. Anciennes réponses rejouées et enregistrement serveur contrôlé avec appels simulés ; historique inchangé, aucun essai avec une vraie réponse élève enregistrée, non publié.
- [x] Page classe : suivi détaillé fermé par défaut, statistiques agrégées sur demande et cache ; devoirs indépendants, erreurs avec reprise. Classe 10I réelle (22 élèves) vérifiée sur ordinateur/téléphone et au clavier ; totaux, réussites, mots vus/maîtrisés et temps comparés aux données brutes ; accès hors classe refusé, coupure simulée puis reprise vérifiées. Contrôle navigateur conservé, 272 tests passent, build OK ; aucune donnée élève modifiée, non publié.
- [x] INP complémentaire : code élève saisi sans nouveau rendu du formulaire à chaque caractère ; normalisation, erreur de code incomplet, restauration du code mémorisé après rechargement/bascule vérifiées sur ordinateur et téléphone. Contrôle navigateur conservé ; 272 tests passent, build OK. Mesures publiées du 12–19 décembre : connexion p75 440 ms (45), accueil 168 ms (128) ; les exercices ont trop peu de mesures pour conclure. Essai local CPU ×4 : maximum 64 ms ordinateur / 96 ms téléphone (pas un INP terrain). Connexion réelle non retestée ; non publié, nouvelle mesure après publication nécessaire.
- [x] INP : saisie enseignant et codes secrets sans nouveau rendu du formulaire à chaque caractère ; mesures publiées du 12–19 décembre : connexion p75 452 ms (46), accueil 168 ms (128). Même essai local CPU ×4 : temps de traitement cumulé 2113 → 351 ms, maximum observé 88 → 64 ms (pas un INP terrain). Saisie, changements de mode, données de connexion interceptées et lecture facile vérifiés sur ordinateur/téléphone ; 272 tests passent. Pas de compte créé, aucune connexion réelle testée ; non publié, nouvelle mesure terrain après publication nécessaire.
- [x] Alerte de blocage du pluriel : lecture sans expression à retours arrière ; tests de mots importés très longs et maintien des pluriels existants.
- [ ] Deux alertes d’identité enseignant : décision de Maxime attendue avant de modifier l’approbation des nouveaux collègues (vérification indépendante sans e-mail obligatoire) ; accès actuels inchangés.
- [x] Audio IA des mots : voix Eldrin choisie, génération ciblée et fichiers privés réutilisés ; coût de génération expliqué sur la liste. Trois nouveaux audios réellement générés, puis réutilisés lors d’un second essai ; lecture et réécoute dans les écrans QCM audio et dictée vérifiées à 390×630, avec la session enseignant (pas de compte élève, aucune réponse enregistrée). Listes d’essai supprimées, mémoire et règle enregistrées ; non publié. Le quiz au tableau garde la voix de l’appareil ; l’accès audio avec une vraie session élève et Safari/iPhone physique restent non vérifiés.
- [x] Devoir à plusieurs classes : cases « Donner aussi à d'autres classes » avec une date limite par classe, un devoir indépendant par classe ; 3 tests, vrai devoir donné à deux classes d'essai puis relu en base, téléphone/ordinateur vérifiés, données d'essai supprimées ; non publié.
- [x] Option pluriel sous Écriture : case dans le devoir, deux champs Singulier/Pluriel, mot complet ou terminaison ; devoir réel fait par un élève d’essai sur téléphone (réponses justes et fausse enregistrées et rattachées au devoir, 3/3 validés), données d’essai supprimées ; non publié.
- [x] Couleurs des articles : der bleu, die rouge, das vert, pluriel et suffixes jaune/orange sur les cartes, QCM, corrections, duels et listes enseignant ; 4 tests passent, couleurs vérifiées côté élève sur téléphone ; non publié.
- [x] Noms des élèves : boutons d’enregistrement en haut et en bas, confirmation, modifications visibles, validation au clavier et ordre stable ; 2 tests passent, deux noms réellement sauvegardés puis relus après rechargement, ordinateur/mobile vérifiés, classe et codes temporaires supprimés ; non publié.
- [x] Devoirs individuels : choix « Toute la classe » ou « Certains élèves seulement » à la création, suivi et bilan limités aux élèves choisis, rien de visible côté élève ; accès vérifié en base (élève choisi voit, camarade non, élève d’une autre classe refusé) et écran de choix vérifié ordinateur/mobile sans créer de devoir réel ; non publié.
- [x] Recherche dans Mes listes : titre et description/thème, sans auteur ; 4 tests passent, recherche/effacement vérifiés sur 36 listes réelles dans le compte enseignant et sur mobile, classeurs et attributions inchangés ; non publié.
- [x] Bibliothèque commune : recherche par titre et description/thème, sans auteur, combinée aux degrés ; 20 tests passent, résultats réels, pagination, effacement et affichage ordinateur/mobile vérifiés avec un compte temporaire. Listes d’essai supprimées ; non publié.
- [x] Phrases IA : cases à cocher par mot, sélection rapide et génération ciblée ; 4 tests passent, phrase réelle sauvegardée et relue sur un seul mot avec compte enseignant temporaire, autres mots inchangés, ordinateur/mobile vérifiés. Liste temporaire supprimée ; non publié.
- [x] Bibliothèque commune — étape 1 : degré scolaire 9H/10H/11H sur chaque liste, sans modifier A1/A2/B1 ; champ présent, 10 tests passés, boutons vérifiés dans le compte enseignant sur mobile et ordinateur. Sauvegarde réelle non exercée ; écran non publié.
- [x] Bibliothèque commune — étape 2 : partage/retrait sur chaque liste, bibliothèque filtrée 9H/10H/11H, aperçu et copie indépendante réservés aux enseignants approuvés ; copie et modification réelles vérifiées avec un compte temporaire, refus élève/visiteur contrôlés, 14 tests passent, affichage mobile/ordinateur vérifié ; non publié. Listes temporaires supprimées, devoirs et historique inchangés.
- [x] Gestion des collègues depuis le compte responsable : activation réelle d’un compte temporaire, accès enseignant relu et refus des autres comptes vérifiés ; non publié.
- [x] Réponses hors sélection sauvegardées sans rejet ; rattachement direct et atomique au devoir via la fonction existante, sans retoucher l’historique ; écran de chargement avant les exercices. 62 tests passent et une réponse réelle du compte Eleve Test est enregistrée avec le bon devoir.
- [x] Alerte près de la mascotte pour les duels en attente, accès direct à la question ; vérifiée sur téléphone avec un défi simulé (aucun défi actif du compte test).
- [x] Tetris, révisions, duels et quiz adaptés à la hauteur visible ; révisions et Tetris contrôlés sur 643×581, 390×844, 360×640 et 844×390. Duels/quiz en classe et clavier mobile réel non retestés ; 17 tests passent.
- [x] Devoirs : couverture 1x/2x par exercice, enchaînement direct et validation cohérente élève/enseignant/bilan ; tests automatiques.
- [x] Vérification navigateur avec Maxime Test et réponses interceptées : reprise des 5 mots après une série de 20, seconde tentative des mots ratés, seuil obligatoire ; aucun résultat réel modifié. Sauvegarde réelle non retestée.
- [x] Choix de liste dans « Ma séance du jour » et « Choisir mon entraînement », dernière attribution par défaut ; tests automatiques.
- [x] Vérification avec les comptes Maxime Test et Eleve Test : accueil réel et réponse du devoir sauvegardée puis relue.
- [x] Tolérance des espaces en écriture/texte à trou + trémas via touches mortes (¨ et " valent ä/ö/ü) — 57 tests passent.

- [x] Dictée audio 🎧 (écouter sans voir, écrire ; compte comme Écriture).

## En cours (suite)
- [x] Dix mascottes de face avec accessoires dessinés sur la tête, le corps ou dans la patte ; rendu partagé duels/quiz/vestiaire. Affichage et sélection vérifiés sur ordinateur/mobile avec sauvegarde interceptée, sans modification de compte ; 7 tests et build OK.
- [x] Tenue de mascotte sauvegardée sur le compte (profiles.outfit + save_my_outfit) et affichée comme avatar dans le quiz en classe, les duels et le record de classe ; non testée avec un vrai compte élève.

- [x] Révisions libres pendant un devoir actif rattachées à ce devoir (réponses + temps) ; rien avant l'attribution ne compte.
- [x] Colonne « Temps » par chapitre dans le tableau de la classe.
- [x] Élèves classés de 1 à 30 (devoirs et tableau).
- [x] Codes élèves : bouton « 🔑 Codes élèves » sur la page de la classe ouvrant une fenêtre au lieu de la section toujours affichée.
- [x] Puits Wort-Tetris resserré sur téléphone (bordures et rangées du haut réduites) pour que les trois réponses restent visibles ; contrôlé sur 643×581, 390×844 et 360×640 en jouant réellement jusqu'à l'exercice de frappe.
- [x] Site republié sur https://vokabelncoso.lovable.app (mascottes entières, exercices adaptés à l'écran, puits Tetris compacté).
- [x] Site republié (vérification serveur du code élève, accès duel après révocation, lecture de sa propre meilleure série au jeu des paires) ; écran de connexion testé en ligne avec un code inconnu.

## Propositions en attente de choix
- [ ] PWA (bouton d'installation smartphone)
- [ ] Import rapide de listes (« die Hose = le pantalon »)
- [ ] Bilan de progression par élève
