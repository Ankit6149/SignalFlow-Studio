package studio.signalflow.owner;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** The phone and the web use the same records and exact-revision operations. */
final class OwnerApi {
    interface Network {
        OwnerTransport.Response send(String method, String path, byte[] body) throws IOException;
    }

    static final class Failure extends IOException {
        private static final long serialVersionUID = 1L;
        final int status;
        final String code;

        Failure(int status, String code, String message) {
            super(message);
            this.status = status;
            this.code = code;
        }

        boolean requiresUnlock() {
            return status == 401;
        }

        boolean uncertain() {
            return status == 0 || status >= 500;
        }

        boolean stale() {
            return (status == 409 && (code.startsWith("stale_") || code.equals("planning_stale_strategy")))
                    || code.equals("stale_opportunity_source") || code.equals("stale_review_source");
        }
    }

    final OwnerTransport transport;
    private final Network network;

    OwnerApi(OwnerTransport transport) {
        this.transport = transport;
        this.network = transport::send;
    }

    OwnerApi(Network network) {
        this.transport = null;
        this.network = network;
    }

    boolean unlock(String key) throws IOException {
        JSONObject result = send("POST", "/api/session", json("access_key", key), false);
        if (!result.optBoolean("locked") || !result.optBoolean("owner_access_configured")) {
            throw new Failure(403, "owner_lock_required",
                    "The Android companion needs an owner-locked workspace. Check this workspace address.");
        }
        return result.optBoolean("authenticated");
    }

    boolean sessionActive() throws IOException {
        JSONObject status = send("GET", "/api/session", null, false);
        return status.optBoolean("locked") && status.optBoolean("owner_access_configured")
                && status.optBoolean("authenticated");
    }

    JSONArray listSignals() throws IOException {
        return requiredArray(send("GET", "/api/signals"), "signals");
    }

    JSONObject saveSignal(String headline, String thought, String privacy) throws IOException {
        if (!"public".equals(privacy) && !"workspace_private".equals(privacy)) {
            throw new Failure(400, "local_only", "Keep this thought on this device.");
        }
        return requiredObject(send("POST", "/api/signals", json("headline", headline, "summary", thought,
                "privacyClassification", privacy)), "signal");
    }

    JSONObject evaluate(String signalId) throws IOException {
        return requiredObject(send("PATCH", "/api/opportunities", json("action", "evaluate", "signalId", signalId)), "opportunity");
    }

    JSONArray listOpportunities() throws IOException {
        return requiredArray(send("GET", "/api/opportunities"), "opportunities");
    }

    JSONObject selectAngle(String opportunityId, String angleId) throws IOException {
        return requiredObject(send("PATCH", "/api/opportunities",
                json("action", "select_angle", "opportunityId", opportunityId, "angleId", angleId)), "opportunity");
    }

    JSONObject voice() throws IOException {
        return requiredObject(send("GET", "/api/identity"), "profile");
    }

    JSONObject saveVoice(String topics, String principles, String boundaries) throws IOException {
        JSONObject profile = json("primaryTopics", topics, "writingPrinciples", principles, "blockedTopics", boundaries);
        return requiredObject(send("POST", "/api/identity", json("profile", profile)), "profile");
    }

    JSONObject plan(String opportunityId) throws IOException {
        return requiredObject(send("GET", "/api/planning?opportunityId=" + encode(opportunityId)), "plan");
    }

    JSONObject buildPlan(String opportunityId) throws IOException {
        return requiredObject(send("POST", "/api/planning", json("action", "build_strategy", "opportunityId", opportunityId)), "plan");
    }

    JSONObject approvePlan(String opportunityId, String strategyId, int version) throws IOException {
        return send("POST", "/api/planning", json("action", "approve_strategy", "opportunityId", opportunityId,
                "strategyId", strategyId, "expectedStrategyRevision", version));
    }

    JSONObject prepare(String pieceId) throws IOException {
        return requiredObject(send("POST", "/api/gp2/preparation", json("contentPieceId", pieceId)), "preparation");
    }

    JSONObject reviewBundle(String pieceId) throws IOException {
        return requiredObject(send("GET", "/api/platform-review?contentPieceId=" + encode(pieceId)), "bundle");
    }

    JSONObject edit(Revision target, String content, JSONArray segments) throws IOException {
        JSONObject body = json("action", "edit_revision", "platformVariantId", target.variantId,
                "expectedCurrentRevisionId", target.revisionId);
        if (segments == null) {
            put(body, "format", "single_post");
            put(body, "content", content);
        } else {
            put(body, "format", "thread");
            put(body, "segments", segments);
        }
        return send("POST", "/api/platform-review", body);
    }

    JSONObject review(Revision target) throws IOException {
        return send("POST", "/api/platform-review", reviewAction("review_revision", target));
    }

    JSONObject approve(Revision target) throws IOException {
        JSONObject body = reviewAction("approve_revision", target);
        put(body, "expectedReviewId", target.reviewId);
        return send("POST", "/api/platform-review", body);
    }

    private JSONObject reviewAction(String action, Revision target) {
        return json("action", action, "platformVariantId", target.variantId,
                "platformVariantRevisionId", target.revisionId, "expectedCurrentRevisionId", target.revisionId);
    }

    boolean verifyCopy(Revision target) throws IOException {
        JSONArray upcoming = requiredArray(send("GET", "/api/today/decisions"), "comingUp");
        for (JSONObject piece : records(upcoming)) {
            if (!target.pieceId.equals(piece.optString("contentPieceId"))) continue;
            for (JSONObject destination : records(piece.optJSONArray("destinations"))) {
                if (ReviewRules.matchesApproved(target.variantId, target.revisionId, target.text,
                        destination.optString("platformVariantId"), destination.optString("platformVariantRevisionId"),
                        approvedText(destination), destination.optString("status"))) {
                    return true;
                }
            }
        }
        return false;
    }

    static String approvedText(JSONObject revision) {
        List<String> segments = new ArrayList<>();
        JSONArray values = revision.optJSONArray("segments");
        if (values != null) {
            for (int index = 0; index < values.length(); index++) segments.add(values.optString(index));
        }
        return ReviewRules.copyText(revision.optString("content"), segments);
    }

    static final class Revision {
        final String pieceId;
        final String variantId;
        final String revisionId;
        final String reviewId;
        final String text;

        Revision(String pieceId, JSONObject variant, JSONObject revision, JSONObject review) {
            this.pieceId = pieceId;
            variantId = variant.optString("platformVariantId");
            revisionId = revision.optString("platformVariantRevisionId");
            reviewId = review == null ? "" : review.optString("platformVariantReviewId");
            text = approvedText(revision);
            if (pieceId.isEmpty() || variantId.isEmpty() || revisionId.isEmpty()) {
                throw new IllegalArgumentException("The workspace did not provide an exact draft reference.");
            }
        }
    }

    private JSONObject send(String method, String path) throws IOException {
        return send(method, path, null);
    }

    private JSONObject send(String method, String path, JSONObject body) throws IOException {
        return send(method, path, body, true);
    }

    private JSONObject send(String method, String path, JSONObject body, boolean requireOk) throws IOException {
        OwnerTransport.Response response;
        try {
            response = network.send(method, path, body == null ? null : body.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException error) {
            throw new Failure(0, "connection_failed", "Could not confirm the workspace request. Refresh before retrying.");
        }
        String code = "";
        JSONObject data;
        try {
            data = new JSONObject(response.body);
            code = data.optString("code");
        } catch (JSONException malformed) {
            data = null;
        }
        if (response.status == 401) {
            throw new Failure(401, "owner_session_required", "Unlock your owner workspace to continue.");
        }
        if (response.status < 200 || response.status >= 300 || data == null || requireOk && !data.optBoolean("ok")) {
            throw new Failure(response.status >= 300 ? response.status : 502, code,
                    failureMessage(response.status, code));
        }
        return data;
    }

    private static String failureMessage(int status, String code) {
        if ("voice_profile_required".equals(code)) return "Set up workspace Voice before building a plan.";
        if ("review_required".equals(code)) return "Run checks on the current draft before approving it.";
        if ("review_blocked".equals(code)) return "The current findings block approval. Review them and edit the draft.";
        if ("required_media_pending".equals(code) || code.contains("preview")) return "Review the exact required media in the web workspace.";
        if ("owner_access_unconfigured".equals(code)) return "This deployment does not have an owner lock configured.";
        if (code.startsWith("stale_") || "planning_stale_strategy".equals(code) || status == 409) {
            return "The workspace changed. Refresh and review the current version before trying again.";
        }
        if (status == 403) return "The workspace blocked this request. Check the source privacy setting or review in Studio.";
        if (status >= 500) return "The workspace could not confirm this request. Refresh before retrying.";
        return "The workspace could not use this request. Check the details and try again.";
    }

    static JSONObject json(Object... pairs) {
        JSONObject result = new JSONObject();
        for (int index = 0; index < pairs.length; index += 2) put(result, (String) pairs[index], pairs[index + 1]);
        return result;
    }

    private static void put(JSONObject object, String key, Object value) {
        try {
            object.put(key, value);
        } catch (JSONException error) {
            throw new IllegalArgumentException("Could not prepare the workspace request.", error);
        }
    }

    static JSONObject requiredObject(JSONObject parent, String field) throws Failure {
        JSONObject object = parent.optJSONObject(field);
        if (object == null) throw new Failure(502, "incomplete_response", "The workspace response was incomplete. Refresh before retrying.");
        return object;
    }

    private static JSONArray requiredArray(JSONObject parent, String field) throws Failure {
        JSONArray array = parent.optJSONArray(field);
        if (array == null) throw new Failure(502, "incomplete_response", "The workspace response was incomplete. Refresh before retrying.");
        return array;
    }

    static List<JSONObject> records(JSONArray array) {
        List<JSONObject> result = new ArrayList<>();
        if (array != null) {
            for (int index = 0; index < array.length(); index++) {
                JSONObject object = array.optJSONObject(index);
                if (object != null) result.add(object);
            }
        }
        return result;
    }

    private static String encode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8");
        } catch (java.io.UnsupportedEncodingException impossible) {
            throw new AssertionError(impossible);
        }
    }
}
