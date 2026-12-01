export class OperatorError extends Error {
    constructor(public readonly code: string, message: string, public readonly details?: Record<string, unknown>) {
        super(message);
        this.name = "OperatorError";
    }
}
export function getErrorMessage(error: unknown): string {
    return error instanceof Error
        ? error.message
        : String(error);
}

/**
 * Error catalog — decision D6 (PROJET/README): every error code emitted by
 * the core carries a human-readable message and a suggested fix. The
 * compiler output and the future UI must never show a bare code.
 */
export interface CatalogEntry {
    message: string;
    suggestion: string;
}

export const ERROR_CATALOG: Record<string, CatalogEntry> = {
    TRIGGER_COUNT: {
        message: "Le document doit contenir exactement un trigger supporté (manuel, Dataverse row-changed ou SharePoint fichier créé).",
        suggestion: "Vérifier les nœuds trigger : ni zéro, ni deux. Un flow commence par un seul déclencheur.",
    },
    UNSUPPORTED_BRICK: {
        message: "Cette brique n'est pas compilable dans la version actuelle du compilateur.",
        suggestion: "Consulter `npm run brick list` pour les briques supportées, ou retirer ce nœud avant compilation.",
    },
    CRITICAL_BRICK_DISABLED: {
        message: "Cette opération (suppression de ligne Dataverse) est volontairement bloquée par la politique de sécurité.",
        suggestion: "Les suppressions doivent se faire dans Dataverse directement, jamais via Operator en V2.x.",
    },
    OPENAPI_PARAMETERS_MISSING: {
        message: "L'action connecteur n'a pas d'objet `parameters` dans sa configuration.",
        suggestion: "Ajouter `config.parameters` avec les paramètres requis de l'opération.",
    },
    OPENAPI_REQUIRED_PARAMETER_MISSING: {
        message: "Un paramètre requis par le contrat du connecteur est absent ou vide.",
        suggestion: "Renseigner tous les paramètres marqués requis dans `parameters` (voir le cas matrice correspondant).",
    },
    DANGLING_EDGE: {
        message: "Une arête du graphe référence un nœud qui n'existe pas.",
        suggestion: "Corriger `from`/`to` de l'arête ou ajouter le nœud manquant.",
    },
    DANGLING_CONTAINMENT_EDGE: {
        message: "Une arête de conteneur référence un nœud qui n'existe pas (document Condition).",
        suggestion: "Corriger la relation parent/enfant : les deux extrémités doivent exister dans `nodes`.",
    },
    NORMALIZED_ACTION_NAME_COLLISION: {
        message: "Deux actions obtiennent le même nom normalisé Power Automate.",
        suggestion: "Renommer l'un des identifiants : seuls [A-Za-z0-9_] survivent à la normalisation.",
    },
    ITERATION_CONTEXT_MISSING: {
        message: "`item()` est utilisé hors de toute boucle (Foreach/Select/Query).",
        suggestion: "Déplacer l'expression dans une boucle ou remplacer `item()` par une référence explicite `items('<boucle>')`.",
    },
    LOOP_TARGET_NOT_FOUND: {
        message: "L'expression référence une boucle qui n'existe pas dans ce flow.",
        suggestion: "Vérifier l'identifiant passé à `items('...')` : il doit désigner un nœud Foreach existant.",
    },
    CONDITION_COUNT: {
        message: "Le document Condition doit contenir exactement une condition (document Condition isolé).",
        suggestion: "Un document du compilateur Condition contient un seul nœud control.condition.",
    },
    CONDITION_EXPRESSION_MISSING: {
        message: "La condition n'a pas d'expression (`config.expression`).",
        suggestion: "Ajouter `config.expression`, par exemple `@equals(triggerBody()?['x'], true)`.",
    },
    CONDITION_BRANCH_MISSING: {
        message: "Un enfant de la condition n'a pas de branche (true/false).",
        suggestion: "Renseigner `branch` sur l'arête de conteneur : `true` ou `false`.",
    },
    CONDITION_BRANCH_INVALID: {
        message: "Branche de condition invalide.",
        suggestion: "Les seules branches valides d'une condition sont `true` et `false`.",
    },
    MULTIPLE_CONTAINER_PARENTS: {
        message: "Un nœud est l'enfant de deux conteneurs différents.",
        suggestion: "Un nœud n'appartient qu'à un seul parent : supprimer la relation en trop.",
    },
    SCOPE_BRANCH_MISSING: {
        message: "Un enfant du Scope n'a pas de branche.",
        suggestion: "Renseigner `branch: \"body\"` sur l'arête de conteneur du Scope.",
    },
    SCOPE_BRANCH_INVALID: {
        message: "Branche de Scope invalide.",
        suggestion: "Un Scope n'a qu'une branche : `body`.",
    },
    FOREACH_EXPRESSION_MISSING: {
        message: "La boucle Foreach n'a pas d'expression (`config.foreach`).",
        suggestion: "Ajouter `config.foreach`, par exemple `@createArray('A','B')` ou une référence de données.",
    },
    FOREACH_BRANCH_MISSING: {
        message: "Un enfant du Foreach n'a pas de branche.",
        suggestion: "Renseigner `branch: \"body\"` sur l'arête de conteneur du Foreach.",
    },
    FOREACH_BRANCH_INVALID: {
        message: "Branche de Foreach invalide.",
        suggestion: "Un Foreach n'a qu'une branche : `body`.",
    },
    SWITCH_EXPRESSION_MISSING: {
        message: "Le Switch n'a pas d'expression (`config.expression`).",
        suggestion: "Ajouter `config.expression`, par exemple `@triggerBody()?['status']`.",
    },
    SWITCH_BRANCH_MISSING: {
        message: "Un enfant du Switch n'a pas de branche.",
        suggestion: "Renseigner la branche : `case:<valeur>` ou `default`.",
    },
    SWITCH_BRANCH_INVALID: {
        message: "Branche de Switch invalide.",
        suggestion: "Format attendu : `case:<valeur>` (non vide) ou `default`.",
    },
    SWITCH_CASE_DUPLICATE: {
        message: "Deux branches de Switch portent la même valeur de cas.",
        suggestion: "Fusionner les deux branches ou renommer la valeur de cas.",
    },
    UNTIL_EXPRESSION_MISSING: {
        message: "La boucle Until n'a pas d'expression (`config.expression`).",
        suggestion: "Ajouter `config.expression`, par exemple `@equals(1, 1)` — la condition de sortie.",
    },
    UNTIL_LIMIT_INVALID: {
        message: "La boucle Until n'a pas d'objet `limit` valide.",
        suggestion: "Ajouter `config.limit` : `{ count: <entier positif>, timeout: \"PT1H\" }`.",
    },
    UNTIL_COUNT_INVALID: {
        message: "`limit.count` doit être un entier strictement positif.",
        suggestion: "Exemple : `count: 60`.",
    },
    UNTIL_TIMEOUT_INVALID: {
        message: "`limit.timeout` doit être une durée ISO 8601 non vide.",
        suggestion: "Exemple : `timeout: \"PT1H\"`.",
    },
    UNTIL_BRANCH_MISSING: {
        message: "Un enfant du Until n'a pas de branche.",
        suggestion: "Renseigner `branch: \"body\"` sur l'arête de conteneur du Until.",
    },
    UNTIL_BRANCH_INVALID: {
        message: "Branche de Until invalide.",
        suggestion: "Un Until n'a qu'une branche : `body`.",
    },
    AUTH_TOKEN_MALFORMED: {
        message: "Le token d'accès reçu n'est pas un JWT exploitable.",
        suggestion: "Relancer l'authentification (`operator whoami`) ; si le problème persiste, vérifier l'autorité de token.",
    },
    CONTAINMENT_PARENT_INVALID: {
        message: "Une arête de conteneur part d'un nœud qui n'est pas un conteneur (Condition, Scope, Foreach, Switch, Until).",
        suggestion: "Seules les briques de contrôle peuvent contenir des enfants : retirer l'arête ou la faire partir d'un conteneur.",
    },
    CONTAINMENT_CHILD_INVALID: {
        message: "Un trigger ne peut pas être l'enfant d'un conteneur.",
        suggestion: "Un trigger est toujours à la racine du flow : retirer l'arête de conteneur qui le cible.",
    },
    CONTAINMENT_CYCLE: {
        message: "Les relations de conteneur forment un cycle (un conteneur contient son propre ancêtre).",
        suggestion: "Les conteneurs s'imbriquent en arbre, jamais en boucle : retirer l'arête qui referme le cycle.",
    },
    RESPONSE_STATUS_CODE_MISSING: {
        message: "La brique Response n'a pas de 'statusCode' renseigné : la réponse HTTP n'est pas définie.",
        suggestion: "Ajouter `config.statusCode` sur le nœud, par exemple 200 (ou 400, 404, 500 selon le cas métier).",
    },
    RESPONSE_STATUS_CODE_INVALID: {
        message: "Le 'statusCode' de la brique Response doit être un entier HTTP valide (100 à 599).",
        suggestion: "Corriger `config.statusCode` : un entier entre 100 et 599, par exemple 200.",
    },
    CHILDFLOW_WORKFLOW_ID_MISSING: {
        message: "La brique child flow n'a pas de 'workflowId' renseigné : aucun flow enfant à appeler.",
        suggestion: "Ajouter `config.workflowId` avec le GUID du flow enfant (visible dans Power Automate / Dataverse).",
    },
    CHILDFLOW_WORKFLOW_ID_INVALID: {
        message: "Le 'workflowId' de la brique child flow doit être un GUID valide (format 8-4-4-4-12 hexadécimal).",
        suggestion: "Corriger `config.workflowId` avec le GUID exact du flow enfant à appeler.",
    },
    RECURRENCE_SCHEDULE_MISSING: {
        message: "Le trigger Recurrence n'a pas de bloc 'recurrence' : aucune planification définie.",
        suggestion: "Ajouter `config.recurrence` avec `interval` et `frequency`, par exemple { interval: 1, frequency: \"Day\", timeZone: \"Romance Standard Time\", schedule: { hours: [\"8\"], minutes: [0] } }.",
    },
    RECURRENCE_FREQUENCY_INVALID: {
        message: "La 'frequency' du trigger Recurrence doit être Second, Minute, Hour, Day, Week ou Month.",
        suggestion: "Corriger `config.recurrence.frequency` (casse exacte, ex. \"Day\").",
    },
    RECURRENCE_INTERVAL_INVALID: {
        message: "L''interval' du trigger Recurrence doit être un entier entre 1 et 512.",
        suggestion: "Corriger `config.recurrence.interval` : un entier ≥ 1, par exemple 1 (tous les X 'frequency').",
    },
    LEGACY_EXPRESSION_NOT_COMPILABLE: {
        message: "Cette action utilise le type legacy « Expression », reconnu mais non compilable (décision D8).",
        suggestion: "Retirer l'action du flow ou la remplacer par une action moderne (Compose, Condition…) — l'action legacy reste visible dans l'IR pour l'audit.",
    },

    FLOW_NOT_FOUND: {
        message: "Le flow demandé est introuvable dans l'environnement (ou l'accès est refusé).",
        suggestion: "Vérifier l'identifiant du flow et l'environnement cible, puis lister les flows avec `npm run flow:list`.",
    },

    DATAVERSE_NOT_FOUND: {
        message: "L'entité Dataverse demandée (flow, table, enregistrement) est introuvable dans cet environnement.",
        suggestion: "Vérifier l'identifiant et l'environnement (URL DATAVERSE_URL), puis relister avec la commande list du domaine.",
    },

    DATAVERSE_ETAG_CONFLICT: {
        message: "Conflit de concurrence : le flow a été modifié ailleurs depuis sa dernière lecture (ETag périmé).",
        suggestion: "Relire le flow (pull) pour récupérer l'ETag frais, réappliquer la modification, puis pousser de nouveau.",
    },

    COMMAND_NOT_FOUND: {
        message: "Commande inconnue de l'opérateur.",
        suggestion: "Lister les commandes disponibles avec `npm run command:list` puis corriger l'identifiant.",
    },
    DUPLICATE_COMMAND: {
        message: "Deux commandes portent le même identifiant — enregistrement refusé.",
        suggestion: "Un contrôleur réel remplace un stub du catalogue : retirer le stub en doublon, pas le contrôleur.",
    },
    CATALOG_ONLY_COMMAND: {
        message: "Cette commande est cataloguée mais n'a pas encore de contrôleur branché à operator_run.",
        suggestion: "C'est un cas prévu, pas un bug : exécuter la commande via son script CLI dédié (voir les scripts `npm run`) en attendant son contrôleur.",
    },
    SNAPSHOT_ID_MISSING: {
        message: "L'identifiant du snapshot est requis pour cette commande.",
        suggestion: "Fournir snapshotId (fromId/toId pour un diff, sourceSnapshotId pour une dérivation) — la liste des ids se lit avec `npm run snapshot:list`.",
    },
    SNAPSHOT_NOT_FOUND: {
        message: "Aucun snapshot ne correspond à cet identifiant dans le magasin local.",
        suggestion: "Relire les ids disponibles avec snapshot.list (ou `npm run snapshot:list`) et corriger l'identifiant.",
    },
    SNAPSHOT_KIND_INVALID: {
        message: "Le kind du snapshot n'est pas un SnapshotKind connu.",
        suggestion: "Utiliser l'un des kinds supportés : MANUAL, BEFORE_HOLD, HELD, BEFORE_RESTORE, BEFORE_WRITE, DESIGNER_SAVE, BASELINE.",
    },
    SNAPSHOT_PRESET_INVALID: {
        message: "Le preset de dérivation n'est pas un preset connu.",
        suggestion: "Utiliser l'un des presets supportés : manual-required, template-name, remove-connections, legacy-normalization.",
    },
    SNAPSHOT_FILE_MISSING: {
        message: "Le chemin du fichier clientdata à importer est requis.",
        suggestion: "Fournir file (chemin vers un export clientdata.json valide, tel que produit par le designer Power Automate).",
    },
    FLOW_ID_MISSING: {
        message: "L'identifiant du flow est requis pour cette commande.",
        suggestion: "Fournir flowId (GUID Dataverse du workflow) — les ids se lisent avec `flow.list` (ou `npm run flow:list`).",
    },
    FLOW_IR_MISSING: {
        message: "L'IR (Intermediate Representation) du flow est requise pour cette commande.",
        suggestion: "Fournir ir (objet OperatorIR complet) — l'IR se lit avec `flow pull` ou `ir.import`, et le diff se prédit avec `flow.plan` avant d'appliquer.",
    },
    FLOW_IR_INVALID: {
        message: "L'objet fourni n'est pas une IR Operator valide.",
        suggestion: "Fournir un objet avec version, kind, metadata, nodes (tableau) et edges — la forme exacte se lit avec `flow pull` ; valider d'abord avec `ir.validate`.",
    },
    FLOW_NODE_ID_MISSING: {
        message: "L'identifiant du nœud à intégrer est requis pour cette commande.",
        suggestion: "Fournir nodeId — l'id d'une action (pas un trigger) de l'IR fournie, tel qu'il apparaît dans ir.nodes[].id.",
    },
    INTEGRATION_ANCHOR_MISSING: {
        message: "L'action d'ancrage est requise : la nouvelle action s'exécute « après » elle.",
        suggestion: "Fournir afterAction — le nom d'une action existante du flow live (les noms se lisent avec `flow.inspect`).",
    },
    INTEGRATION_NODE_NOT_FOUND: {
        message: "Le nœud désigné n'existe pas dans l'IR fournie.",
        suggestion: "Corriger nodeId — les ids disponibles se lisent dans ir.nodes[].id de l'IR fournie.",
    },
    INTEGRATION_ANCHOR_NOT_FOUND: {
        message: "L'action d'ancrage n'existe pas dans le flow live.",
        suggestion: "Corriger afterAction — les noms réels des actions se lisent avec `flow.inspect` sur le flow ciblé.",
    },
    INTEGRATION_ACTION_REQUIRED: {
        message: "L'intégration accepte une action, pas un trigger.",
        suggestion: "Choisir un nœud action (ex : compose, OpenApi) — les triggers vivent déjà dans la définition du flow.",
    },
    FLOW_IDENTITY_MISMATCH: {
        message: "L'identité du flow ne correspond pas : l'IR vise un autre flow que le flow live.",
        suggestion: "Vérifier que l'IR cible bien ce flowId (metadata.name identique au nom du flow live) — relire avec `flow.inspect` puis corriger l'IR.",
    },
    MISSING_ETAG: {
        message: "Le flow live n'expose pas d'ETag : l'écriture optimiste est impossible.",
        suggestion: "Relire le flow (pull) pour obtenir un ETag frais ; si l'erreur persiste, vérifier l'état du flow dans Dataverse.",
    },
    LOCAL_ROUNDTRIP_FAILED: {
        message: "Le round-trip local de l'IR n'est pas sans perte : la compilation s'arrête avant tout write.",
        suggestion: "Corriger les différences listées dans le message (voir `compile.roundtrip` pour le détail), puis relancer.",
    },
    FLOW_ROLLBACK_RECORD_MISSING: {
        message: "Aucun enregistrement de push à annuler pour ce flow.",
        suggestion: "Le rollback s'appuie sur l'enregistrement écrit par un push précédent — appliquer d'abord `flow.apply` (ou `npm run flow:push`), ou restaurer un `snapshot.restore`.",
    },
    SOLUTION_ID_MISSING: {
        message: "L'identifiant de la solution est requis pour cette commande.",
        suggestion: "Fournir solutionId (GUID Dataverse) — les ids se lisent avec `solution.list` (ou `npm run solution:list`).",
    },
    ENV_VAR_NAME_MISSING: {
        message: "Le nom logique (schema name) de la variable d'environnement est requis.",
        suggestion: "Fournir schemaName (ex : agl_SiteUrl) — les noms se lisent avec `environment-variable.list`.",
    },
    ENVIRONMENT_VARIABLE_NOT_FOUND: {
        message: "Aucune variable d'environnement ne correspond à ce schema name dans cet environnement.",
        suggestion: "Relire les noms disponibles avec `environment-variable.list` et corriger le schemaName (la casse est ignorée).",
    },
    ENVIRONMENT_VARIABLE_VALUE_MISSING: {
        message: "La variable d'environnement n'a ni valeur courante ni valeur par défaut : rien à résoudre.",
        suggestion: "Renseigner une valeur courante ou une valeur par défaut dans Dataverse (table environmentvariablevalue), puis relancer.",
    },
    CONNECTOR_ID_MISSING: {
        message: "L'identifiant du connecteur est requis pour résoudre une référence de connexion.",
        suggestion: "Fournir connectorId (URL du connecteur, ex : https://unitedstates001.dynamics.com/commondataserviceforapps) — les références existantes se lisent avec `connection-reference.list`.",
    },
    CONNECTION_REFERENCE_INCOMPLETE: {
        message: "La référence de connexion n'a pas de connectionId : le flow serait créé débranché.",
        suggestion: "Créer la connexion dans l'environnement Dataverse (portal Power Platform), puis relancer la résolution.",
    },
    CONNECTION_REFERENCE_NOT_FOUND: {
        message: "Aucune référence de connexion ne correspond à ce connecteur dans cet environnement.",
        suggestion: "Relire les références disponibles avec `connection-reference.list` et corriger connectorId ou logicalName.",
    },
    CONNECTION_REFERENCE_AMBIGUOUS: {
        message: "Plusieurs références de connexion correspondent à ce connecteur.",
        suggestion: "Fournir logicalName pour désigner la bonne référence (les candidats sont listés dans le message d'erreur).",
    },
    CONNECTION_REFERENCE_DUPLICATE_ID: {
        message: "Deux références de connexion portent le même nom logique.",
        suggestion: "Corriger les doublons dans Dataverse (table connectionreference), puis relancer.",
    },
    CONNECTION_REFERENCE_EXPLICIT_REQUIRED: {
        message: "Le mode EXPLICIT exige un nom logique explicite pour la résolution.",
        suggestion: "Fournir logicalName ou repasser OPERATOR_RESOLUTION_MODE sur AUTO.",
    },
    CONNECTION_REFERENCE_INVALID: {
        message: "Dataverse a renvoyé une référence de connexion sans son id ni son nom logique.",
        suggestion: "Vérifier la table connectionreference dans Dataverse — l'enregistrement est incomplet.",
    },
    SOLUTION_ID_INVALID: {
        message: "L'identifiant de la solution n'est pas un GUID valide.",
        suggestion: "Fournir solutionId au format GUID Dataverse (8-4-4-4-12 hexadécimal) — les ids se lisent avec `solution.list`.",
    },
    IMPACT_QUERY_MISSING: {
        message: "La ressource dont on veut l'impact est requise (query manquant).",
        suggestion: "Fournir query : id canonique, id, nom ou alias d'un nœud de l'index (ex : agl_demande) — construit par `workspace.index`.",
    },
    WORKSPACE_INDEX_NOT_FOUND: {
        message: "Aucun index de workspace n'existe pour cette solution : l'impact ne peut pas se lire.",
        suggestion: "Construire l'index d'abord avec `workspace.index` (ou `npm run workspace:index`), puis relancer l'inspection d'impact.",
    },
    COMPILE_NOT_COMPILABLE: {
        message: "L'IR fournie n'est pas compilable en local — la compilation s'arrête avant tout write.",
        suggestion: "Corriger les problèmes listés dans le message (ou les voir en clair avec `compile.validate`), puis relancer.",
    },
    WRITE_CONFIRMATION_REQUIRED: {
        message: "Cette commande modifie l'environnement et exige une confirmation explicite d'écriture.",
        suggestion: "Relancer avec l'option de confirmation d'écriture (l'UI la fournira, la CLI via son flag dédié).",
    },
    WRITE_CONFIRMATION_DENIED: {
        message: "L'humain a refusé (ou n'a pas pu confirmer) cette écriture via la demande de confirmation.",
        suggestion: "Redemander la confirmation à l'humain, puis relancer avec confirmWrite: true — ou abandonner l'action. Un refus n'est jamais contournable.",
    },
    FLOW_CREATE_NOT_VERIFIED: {
        message: "Le flow a peut-être été créé, mais la relecture par nom ne le trouve pas — état non vérifié.",
        suggestion: "Relancer flow:list (ou workspace:index) pour retrouver le flow par son nom exact ; si absent, le POST a échoué silencieusement — vérifier les erreurs Dataverse précédentes.",
    },
    FLOW_NAME_MISSING: {
        message: "Aucun nom de flow : ni FLOW_NAME, ni name/role dans l'IR d'authoring.",
        suggestion: "Nommer le flow dans l'IR (« name: » ou « solutionCode + role: » pour « [code solution] - [rôle] »), ou fournir FLOW_NAME.",
    },
    BUSINESS_EVENT_TABLE_MISSING: {
        message: "Le trigger Business Event n'a pas de table : 'table' est requis dans la config.",
        suggestion: "Renseigner config.table avec le nom logique de la table (ex : agl_demande) — voir le flow Odyssée de référence.",
    },
    BUSINESS_EVENT_SDK_MESSAGE_MISSING: {
        message: "Le trigger Business Event n'a pas de message SDK : 'sdkMessage' est requis dans la config.",
        suggestion: "Renseigner config.sdkMessage avec le nom du business event (ex : agl_SendToValidation).",
    },
    CONNECTION_REFERENCE_MISSING: {
        message: "Un connecteur du flow n'a aucune connexion déclarée : le flow serait créé débranché.",
        suggestion: "Lancer `npm run connection:list` pour voir les références disponibles, puis déclarer la section `connections:` dans l'authoring (nom de référence API -> logical name), ou fournir FLOW_CONNECTIONS.",
    },
    AIBUILDER_PROMPT_ID_MISSING: {
        message: "L'action AI Builder n'a pas de prompt : 'promptId' est requis dans la config.",
        suggestion: "Renseigner config.promptId avec l'id de l'enregistrement du prompt custom (ex : 385da21b-6c83-4eee-9079-9d26b74a6ffd — voir le flow OCRDocument d'Odyssée).",
    },
    AIBUILDER_PARAMETERS_MISSING: {
        message: "L'action AI Builder n'a pas d'entrées : 'parameters' est requis dans la config.",
        suggestion: "Renseigner config.parameters avec les entrées du prompt (ex : 'item/requestv2/document/base64Encoded').",
    },
    CRITICAL_CONFIRMATION_REQUIRED: {
        message: "Opération critique (rollback, restauration) : double confirmation requise.",
        suggestion: "Relancer avec les confirmations écriture ET critique (l'UI demandera les deux).",
    },
    UNEXPECTED_ERROR: {
        message: "Erreur inattendue — hors catalogue.",
        suggestion: "Relancer la commande ; si l'erreur persiste, noter le message brut et ouvrir une issue avec la sortie complète.",
    },

};

export interface ExplainedIssue {
    code: string;
    humanMessage: string;
    suggestion: string;
}

export function explainIssue(code: string): { code: string; message: string; suggestion: string } {
    const entry = ERROR_CATALOG[code];
    if (entry) {
        return { code, message: entry.message, suggestion: entry.suggestion };
    }
    return {
        code,
        message: `Code d'erreur non documenté : ${code}.`,
        suggestion: "Signaler ce code pour qu'il soit ajouté au catalogue (src/core/errors.ts).",
    };
}

/**
 * Enriches compile issues with their catalog explanation. Used by
 * compile:validate output and, later, by the web UI.
 */
export function explainIssues<T extends { code: string }>(issues: T[]): Array<T & Pick<ExplainedIssue, "humanMessage" | "suggestion">> {
    return issues.map((issue) => {
        const explained = explainIssue(issue.code);
        return {
            ...issue,
            humanMessage: explained.message,
            suggestion: explained.suggestion,
        };
    });
}
