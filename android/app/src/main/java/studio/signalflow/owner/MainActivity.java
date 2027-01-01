package studio.signalflow.owner;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.PersistableBundle;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

public final class MainActivity extends Activity {
    private enum Screen { UNLOCK, CAPTURE, THOUGHTS, PLAN, REVIEW, EDIT }
    private static final int BG = Color.rgb(247, 246, 241);
    private static final int INK = Color.rgb(24, 32, 28);
    private static final int SUBTLE = Color.rgb(66, 77, 71);
    private static final int ACCENT = Color.rgb(43, 87, 69);
    private static final int LINE = Color.rgb(209, 215, 205);

    private final ExecutorService requests = Executors.newSingleThreadExecutor();
    private final List<View> controls = new ArrayList<>();
    private final Map<String, DraftEdit> edits = new LinkedHashMap<>();
    private Screen screen = Screen.UNLOCK;
    private Screen returnAfterUnlock = Screen.CAPTURE;
    private OwnerApi api;
    private String address = "";
    private String headline = "";
    private String thought = "";
    private boolean publicThought;
    private boolean busy;
    private boolean captureUncertain;
    private boolean duplicateMayExist;
    private String uncertainHeadline = "";
    private String uncertainSummary = "";
    private String uncertainPrivacy = "";
    private String notice = "";
    private String topics = "";
    private String principles = "";
    private String boundaries = "";
    private JSONArray thoughts = new JSONArray();
    private JSONArray opportunities = new JSONArray();
    private JSONObject opportunity;
    private JSONObject voice;
    private JSONObject plan;
    private JSONObject preparation;
    private JSONObject review;
    private String pieceId = "";
    private DraftEdit activeEdit;
    private boolean reviewNeedsRefresh;
    private LinearLayout body;
    private TextView feedback;
    private ProgressBar progress;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::navigateBack);
        }
        render();
    }

    @Override protected void onDestroy() {
        requests.shutdown();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        navigateBack();
    }

    private void navigateBack() {
        if (busy) return;
        switch (screen) {
            case UNLOCK: finish(); break;
            case CAPTURE: finish(); break;
            case THOUGHTS: show(Screen.CAPTURE); break;
            case PLAN: show(Screen.THOUGHTS); break;
            case REVIEW: show(Screen.PLAN); break;
            case EDIT: show(Screen.REVIEW); break;
        }
    }

    private void render() {
        controls.clear();
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
                root.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
            }
            return insets;
        });
        LinearLayout header = new LinearLayout(this);
        header.setPadding(dp(18), dp(7), dp(12), dp(7));
        header.setGravity(android.view.Gravity.CENTER_VERTICAL);
        TextView brand = text("SignalFlow Studio", 17, INK);
        brand.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        header.addView(brand, new LinearLayout.LayoutParams(0, dp(46), 1));
        brand.setGravity(android.view.Gravity.CENTER_VERTICAL);
        if (screen != Screen.UNLOCK) {
            Button lock = button("Lock", false, () -> {
                api.transport.clear();
                returnAfterUnlock = screen;
                show(Screen.UNLOCK);
            });
            header.addView(lock);
        }
        root.addView(header);
        feedback = text(notice, 14, INK);
        feedback.setPadding(dp(18), dp(8), dp(18), dp(8));
        feedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        root.addView(feedback);
        feedback.setVisibility(notice.isEmpty() ? View.GONE : View.VISIBLE);
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        root.addView(progress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4)));
        progress.setVisibility(View.GONE);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(18), dp(10), dp(18), dp(28));
        body.setFocusableInTouchMode(true);
        scroll.addView(body);
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
        root.requestApplyInsets();
        switch (screen) {
            case UNLOCK: renderUnlock(); break;
            case CAPTURE: renderCapture(); break;
            case THOUGHTS: renderThoughts(); break;
            case PLAN: renderPlan(); break;
            case REVIEW: renderReview(); break;
            case EDIT: renderEdit(); break;
        }
        body.requestFocus();
    }

    private void renderUnlock() {
        heading("Connect to your workspace", 27);
        paragraph("Unlock the same owner workspace you use in Studio. Your access key stays out of app storage.");
        EditText origin = field(body, "Workspace HTTPS origin", address, 500, false,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI, value -> address = value);
        EditText key = field(body, "Owner access key", "", 256, false,
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD, null);
        key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        addAction(body, "Unlock workspace", true, () -> {
            String endpoint;
            try {
                endpoint = OwnerTransport.requireOrigin(origin.getText().toString()).toASCIIString();
            } catch (IllegalArgumentException error) {
                message(error.getMessage());
                origin.requestFocus();
                return;
            }
            if (api != null && !api.transport.origin.toASCIIString().equals(endpoint)) {
                message("Reopen the app to connect to another workspace. Keep a separate copy of any unsaved text first.");
                return;
            }
            String enteredKey = key.getText().toString().trim();
            if (enteredKey.isEmpty()) {
                message("Enter your owner access key.");
                key.requestFocus();
                return;
            }
            key.setText("");
            hideKeyboard();
            OwnerApi candidate = api == null ? new OwnerApi(new OwnerTransport(endpoint)) : api;
            run("Unlocking workspace…", () -> {
                if (!candidate.unlock(enteredKey) || !candidate.sessionActive()) {
                    throw new OwnerApi.Failure(401, "owner_session_required", "Could not establish the owner session.");
                }
                return candidate;
            }, result -> {
                api = result;
                address = endpoint;
                Screen target = returnAfterUnlock;
                if (target == Screen.REVIEW) {
                    loadReview();
                } else {
                    show(target);
                }
            });
        });
    }

    private void renderCapture() {
        heading("Capture a thought", 27);
        paragraph("Save a moment from your work. Open it later to decide whether it is worth sharing.");
        field(body, "Headline (optional)", headline, 240, false, InputType.TYPE_CLASS_TEXT, value -> headline = value);
        field(body, "What happened?", thought, 12_000, true, InputType.TYPE_CLASS_TEXT, value -> thought = value);
        Switch share = new Switch(this);
        share.setText("Public source");
        share.setTextColor(INK);
        share.setTextSize(16);
        share.setMinHeight(dp(48));
        share.setChecked(publicThought);
        share.setOnCheckedChangeListener((view, enabled) -> publicThought = enabled);
        controls.add(share);
        body.addView(share);
        paragraph("By default, this thought is private to your owner workspace. Keep device-only or restricted material out of this form.");
        if (captureUncertain) {
            paragraph("The previous save was uncertain. Check the workspace before trying again.");
            addAction(body, "Check workspace for the save", true, this::checkUncertainCapture);
        } else if (duplicateMayExist) {
            paragraph("A matching thought exists in the workspace. Your form is still here so you can compare it.");
            addAction(body, "Save as a separate thought", false, () -> confirmAction("Save a separate thought?",
                    "This creates a new workspace record even if the previous save succeeded.", "Save separate thought", this::saveThought));
        } else {
            addAction(body, "Save to workspace", true, this::saveThought);
        }
        addAction(body, "Saved thoughts", false, this::loadThoughts);
    }

    private void saveThought() {
        String title = headline.trim();
        String summary = thought.trim();
        if (summary.isEmpty() && title.isEmpty()) {
            message("Write a thought or headline before saving.");
            return;
        }
        String privacy = publicThought ? "public" : "workspace_private";
        hideKeyboard();
        run("Saving thought…", () -> api.saveSignal(title, summary, privacy), signal -> {
            headline = "";
            thought = "";
            publicThought = false;
            captureUncertain = false;
            duplicateMayExist = false;
            JSONArray updated = new JSONArray();
            updated.put(signal);
            for (JSONObject old : OwnerApi.records(thoughts)) {
                if (!old.optString("signalId").equals(signal.optString("signalId"))) updated.put(old);
            }
            thoughts = updated;
            show(Screen.THOUGHTS, "Saved to your workspace.");
        }, error -> {
            if (!(error instanceof OwnerApi.Failure) || ((OwnerApi.Failure) error).uncertain()) {
                uncertainHeadline = title.isEmpty() ? summary.substring(0, Math.min(summary.length(), 240)) : title;
                uncertainSummary = summary.isEmpty() ? title : summary;
                uncertainPrivacy = privacy;
                captureUncertain = true;
                duplicateMayExist = false;
                show(Screen.CAPTURE, "The app could not confirm the save. Your thought is still in this form.");
                return true;
            }
            return false;
        });
    }

    private void checkUncertainCapture() {
        run("Checking workspace…", api::listSignals, records -> {
            thoughts = records;
            captureUncertain = false;
            duplicateMayExist = false;
            for (JSONObject signal : OwnerApi.records(records)) {
                if (uncertainHeadline.equals(signal.optString("headline"))
                        && uncertainSummary.equals(signal.optString("summary"))
                        && uncertainPrivacy.equals(signal.optString("privacyClassification"))) {
                    duplicateMayExist = true;
                    break;
                }
            }
            show(Screen.CAPTURE, duplicateMayExist ? "A matching thought is in Saved thoughts." : "No matching thought was found. You can try saving again.");
        });
    }

    private void loadThoughts() {
        hideKeyboard();
        run("Loading saved thoughts…", () -> new JSONArray[] {api.listSignals(), api.listOpportunities()}, records -> {
            thoughts = records[0];
            opportunities = records[1];
            show(Screen.THOUGHTS);
        });
    }

    private void renderThoughts() {
        heading("Saved thoughts", 27);
        addAction(body, "Capture a thought", true, () -> show(Screen.CAPTURE));
        addAction(body, "Refresh saved thoughts", false, this::loadThoughts);
        if (thoughts.length() == 0) paragraph("Thoughts saved to this workspace will appear here.");
        for (JSONObject signal : OwnerApi.records(thoughts)) {
            LinearLayout card = card(body);
            String title = signal.optString("headline");
            String signalId = signal.optString("signalId");
            addHeading(card, title, 20);
            addText(card, signal.optString("summary"), 16, INK, false);
            JSONObject existing = findOpportunity(signalId);
            addAction(card, existing != null ? "Open plan" : "Evaluate thought", true, () -> {
                if (existing != null) {
                    openPlan(existing, null);
                } else {
                    run("Evaluating thought…", () -> api.evaluate(signalId), record -> {
                        rememberOpportunity(record);
                        openPlan(record, null);
                    });
                }
            });
        }
    }

    private JSONObject findOpportunity(String signalId) {
        for (JSONObject item : OwnerApi.records(opportunities)) {
            JSONArray sources = item.optJSONArray("signalIds");
            if (sources == null) continue;
            for (int index = 0; index < sources.length(); index++) {
                if (signalId.equals(sources.optString(index))) return item;
            }
        }
        return null;
    }

    private void rememberOpportunity(JSONObject record) {
        JSONArray current = new JSONArray().put(record);
        for (JSONObject item : OwnerApi.records(opportunities)) {
            if (!item.optString("opportunityId").equals(record.optString("opportunityId"))) current.put(item);
        }
        opportunities = current;
    }

    private void openPlan(JSONObject record, String feedbackText) {
        boolean newOpportunity = opportunity == null || !record.optString("opportunityId").equals(opportunity.optString("opportunityId"));
        opportunity = record;
        if (newOpportunity) {
            plan = null;
            preparation = null;
            pieceId = "";
            review = null;
        }
        String id = record.optString("opportunityId");
        run("Loading workspace plan…", () -> new JSONObject[] {api.plan(id), api.voice()}, loaded -> {
            plan = loaded[0];
            voice = loaded[1];
            show(Screen.PLAN, feedbackText == null ? "" : feedbackText);
        });
    }

    private void refreshPlan() {
        String id = opportunity.optString("opportunityId");
        run("Refreshing plan…", () -> new Object[] {api.listOpportunities(), api.plan(id), api.voice()}, result -> {
            opportunities = (JSONArray) result[0];
            for (JSONObject item : OwnerApi.records(opportunities)) {
                if (id.equals(item.optString("opportunityId"))) opportunity = item;
            }
            plan = (JSONObject) result[1];
            voice = (JSONObject) result[2];
            show(Screen.PLAN, "Workspace plan refreshed.");
        });
    }

    private void renderPlan() {
        if (opportunity == null || plan == null) {
            heading("Plan this thought", 27);
            addAction(body, "Saved thoughts", false, this::loadThoughts);
            return;
        }
        heading(opportunity.optString("title", "Plan this thought"), 27);
        paragraph(opportunity.optString("summary"));
        String recommendation = opportunity.optString("recommendation");
        if (!"post".equals(recommendation)) {
            heading("hold".equals(recommendation) ? "Gather more evidence" : "Skip this thought", 20);
            paragraph(opportunity.optString("whyNow", "This thought is saved for later."));
        } else {
            renderPostPlan();
        }
        addAction(body, "Refresh plan", false, this::refreshPlan);
        addAction(body, "Saved thoughts", false, this::loadThoughts);
    }

    private void renderPostPlan() {
        JSONObject strategy = plan.optJSONObject("strategy");
        JSONObject piece = plan.optJSONObject("contentPiece");
        boolean hasVoice = hasCompleteVoice(voice);
        if (strategy == null && opportunity.optString("selectedAngleId").isEmpty()) {
            heading("Choose a direction", 20);
            for (JSONObject angle : OwnerApi.records(opportunity.optJSONArray("candidateAngles"))) {
                LinearLayout card = card(body);
                String label = angle.optString("title");
                addHeading(card, label, 18);
                addText(card, angle.optString("summary"), 16, INK, false);
                addAction(card, "Choose " + label, true, () -> {
                    String id = opportunity.optString("opportunityId");
                    run("Saving direction…", () -> api.selectAngle(id, angle.optString("angleId")), result -> {
                        opportunity = result;
                        rememberOpportunity(result);
                        show(Screen.PLAN, "Direction saved.");
                    });
                });
            }
            return;
        }
        if (strategy == null && !hasVoice) {
            renderVoice();
            return;
        }
        if (strategy == null) {
            heading("Build your plan", 20);
            paragraph("SignalFlow uses your workspace Voice to propose a direction and evidence for the drafts.");
            addAction(body, "Build plan", true, () -> run("Building plan…",
                    () -> api.buildPlan(opportunity.optString("opportunityId")), result -> {
                        plan = result;
                        show(Screen.PLAN);
                    }));
            return;
        }
        renderStrategy(strategy);
        boolean mediaRequired = requiresMedia(strategy);
        if ("approved".equals(strategy.optString("status")) && piece != null) {
            String id = piece.optString("contentPieceId");
            pieceId = id;
            renderPreparationStatus();
            addAction(body, "Review drafts", true, this::loadReview);
            if (mediaRequired) {
                paragraph("This plan requires media. Continue any media recovery in the web workspace.");
            } else if (preparation == null || !"ready_for_judgment".equals(preparation.optString("status"))) {
                addAction(body, "Resume preparation", false, () -> confirmAction("Resume preparation?",
                        "This may generate missing drafts or run their checks.", "Resume", () ->
                                run("Preparing drafts…", () -> api.prepare(id), result -> {
                                    preparation = result;
                                    show(Screen.PLAN);
                                })));
            }
        } else if (mediaRequired) {
            paragraph("This plan requires media. Review and approve the plan in the web workspace.");
        } else {
            addAction(body, "Approve plan and prepare", true, () -> confirmAction("Approve this plan?",
                    "SignalFlow will save your plan approval, then attempt to create drafts and run their checks.", "Approve and prepare",
                    () -> run("Approving and preparing…", () -> api.approvePlan(opportunity.optString("opportunityId"),
                            strategy.optString("narrativeStrategyId"), strategy.optInt("strategyRevision")), result -> {
                        plan = result.optJSONObject("plan");
                        preparation = result.optJSONObject("preparation");
                        show(Screen.PLAN);
                    })));
        }
    }

    private static boolean hasCompleteVoice(JSONObject profile) {
        return profile != null && profile.optJSONObject("identity") != null
                && profile.optJSONObject("voice") != null && profile.optJSONObject("boundary") != null;
    }

    private static boolean hasSavedVoiceFields(JSONObject profile) {
        return profile != null && (profile.optJSONObject("identity") != null
                || profile.optJSONObject("voice") != null || profile.optJSONObject("boundary") != null);
    }

    private void renderVoice() {
        heading("Set up workspace Voice", 20);
        if (hasSavedVoiceFields(voice)) {
            paragraph("Workspace Voice is partly set up. Finish it in the web workspace, then refresh this plan.");
            return;
        }
        paragraph("These choices apply to future drafts in this workspace.");
        field(body, "Topics you write about", topics, 1000, true, InputType.TYPE_CLASS_TEXT, value -> topics = value);
        field(body, "Writing principles", principles, 1000, true, InputType.TYPE_CLASS_TEXT, value -> principles = value);
        field(body, "Topics to avoid", boundaries, 1000, true, InputType.TYPE_CLASS_TEXT, value -> boundaries = value);
        addAction(body, "Save workspace Voice", true, () -> {
            hideKeyboard();
            run("Saving workspace Voice…", () -> {
                JSONObject current = api.voice();
                if (hasSavedVoiceFields(current)) return current;
                return api.saveVoice(topics, principles, boundaries);
            }, result -> {
                voice = result;
                show(Screen.PLAN, hasCompleteVoice(result) ? "Workspace Voice is ready."
                        : "Your workspace already has an incomplete Voice profile.");
            });
        });
    }

    private void renderStrategy(JSONObject strategy) {
        heading(strategy.optString("title", "Narrative plan"), 20);
        paragraph(strategy.optString("coreIdea"));
        planDetail("What readers should take away", strategy.optString("audienceTakeaway"));
        listDetail("Story direction", strategy.optJSONArray("narrativeArc"));
        planDetail("Opening", strategy.optString("hookDirection"));
        listDetail("Evidence", strategy.optJSONArray("evidencePlan"));
        listDetail("Facts to preserve", strategy.optJSONArray("factualConstraints"));
        listDetail("Boundaries", strategy.optJSONArray("boundaryConstraints"));
        JSONArray destinations = strategy.optJSONArray("destinationPlan");
        for (JSONObject destination : OwnerApi.records(destinations)) {
            String label = destinationLabel(destination.optString("destination"));
            String decision = destination.optString("decision");
            String format = destination.optString("format");
            String heading = "include".equals(decision) ? label + " · " + format : label + " · " + decision;
            planDetail(heading, destination.optString("reason"));
            JSONArray notes = destination.optJSONArray("adaptationNotes");
            if (notes != null) {
                for (int index = 0; index < notes.length(); index++) paragraph(notes.optString(index));
            }
        }
    }

    private void planDetail(String title, String content) {
        if (content.isEmpty() || "null".equals(content)) return;
        heading(title, 17);
        paragraph(content);
    }

    private void listDetail(String title, JSONArray values) {
        if (values == null || values.length() == 0) return;
        heading(title, 17);
        for (int index = 0; index < values.length(); index++) paragraph(values.optString(index));
    }

    private void renderPreparationStatus() {
        if (preparation == null) return;
        String status = preparation.optString("status");
        if ("ready_for_judgment".equals(status)) {
            paragraph("Drafts and checks are ready for review.");
            return;
        }
        paragraph("Some drafts or checks still need attention. Review what is available or resume preparation.");
        for (JSONObject failure : OwnerApi.records(preparation.optJSONArray("failures"))) {
            String destination = destinationLabel(failure.optString("destination"));
            if (!destination.isEmpty()) paragraph(destination + ": " + failure.optString("stage", "preparation") + " needs attention.");
        }
    }

    private static boolean requiresMedia(JSONObject strategy) {
        if (strategy == null) return false;
        for (JSONObject requirement : OwnerApi.records(strategy.optJSONArray("mediaRequirements"))) {
            String type = requirement.optString("type");
            if (requirement.optBoolean("required") && !type.isEmpty() && !"none".equals(type) && !"text_only".equals(type)) return true;
        }
        return false;
    }

    private void loadReview() {
        if (pieceId.isEmpty()) {
            show(Screen.PLAN, "Approve the plan before opening its drafts.");
            return;
        }
        run("Loading current drafts…", () -> api.reviewBundle(pieceId), bundle -> {
            review = bundle;
            reviewNeedsRefresh = false;
            show(Screen.REVIEW);
        });
    }

    private void renderReview() {
        heading("Review drafts", 27);
        paragraph("Read the saved revision and its findings. Approve the text you want to copy and post yourself.");
        addAction(body, "Refresh drafts", false, this::loadReview);
        if (reviewNeedsRefresh) paragraph("Refresh the workspace before taking another action on these drafts.");
        JSONArray variants = review == null ? null : review.optJSONArray("variants");
        if (variants == null || variants.length() == 0) paragraph("No drafts are loaded yet. Refresh or return to the plan.");
        for (JSONObject entry : OwnerApi.records(variants)) renderDraft(entry);
        addAction(body, "Back to plan", false, () -> {
            if (opportunity == null) show(Screen.THOUGHTS);
            else refreshPlan();
        });
    }

    private void renderDraft(JSONObject entry) {
        JSONObject variant = entry.optJSONObject("variant");
        if (variant == null || "omitted".equals(variant.optString("status"))) return;
        LinearLayout card = card(body);
        String destination = destinationLabel(variant.optString("destination"));
        addHeading(card, destination, 21);
        JSONObject revision = entry.optJSONObject("currentRevision");
        if (revision == null) {
            addText(card, "Draft needs preparation.", 16, INK, false);
            return;
        }
        JSONObject state = entry.optJSONObject("review");
        JSONObject findings = state == null ? null : state.optJSONObject("review");
        OwnerApi.Revision target;
        try {
            target = new OwnerApi.Revision(pieceId, variant, revision, findings);
        } catch (IllegalArgumentException missing) {
            addText(card, missing.getMessage(), 15, INK, false);
            return;
        }
        addText(card, "Revision " + revision.optInt("revisionNumber"), 14, SUBTLE, false);
        addText(card, target.text, 17, INK, false);
        renderFindings(card, findings);
        JSONArray history = entry.optJSONArray("history");
        if (history != null && history.length() > 1) {
            addAction(card, "View " + destination + " revision history", false, () -> showHistory(destination, history));
        }
        boolean mediaBound = revision.optJSONArray("mediaBindings") != null && revision.optJSONArray("mediaBindings").length() > 0;
        boolean mediaBlocked = mediaBound || requiresMedia(plan == null ? null : plan.optJSONObject("strategy"));
        if (mediaBlocked) {
            addText(card, "This draft has media requirements. Review and approve the exact media in the web workspace.", 15, INK, false);
        }
        if (reviewNeedsRefresh) return;
        DraftEdit existing = edits.get(target.variantId);
        if (existing != null) addText(card, "You have an unsaved edit for this draft.", 14, SUBTLE, false);
        if (!mediaBlocked) {
            addAction(card, (existing == null ? "Edit " : "Continue editing ") + destination + " draft",
                    false, () -> openEdit(target, revision, destination, existing));
        }
        if (findings == null && !mediaBlocked) {
            addAction(card, "Run checks for " + destination, true, () ->
                    run("Checking " + destination + "…", () -> api.review(target),
                            result -> reloadReviews("Checks saved for " + destination + "."), this::blockIfReviewStale));
        }
        boolean current = state != null && state.optBoolean("isCurrent");
        boolean planCurrent = state != null && state.optBoolean("planningCurrent");
        if (state != null && state.optBoolean("approvalValid")) {
            addText(card, "Approved. Copy the text to post it yourself.", 15, ACCENT, false);
            addAction(card, "Copy " + destination + " text", true, () -> verifyThenCopy(target, destination, false));
            addAction(card, "View approved " + destination + " text", false, () -> verifyThenCopy(target, destination, true));
        } else if (existing == null && findings != null && ReviewRules.canApprove(current, planCurrent, mediaBlocked,
                target.revisionId, findings.optString("platformVariantRevisionId"), target.reviewId, findings.optString("overallVerdict"))) {
            addAction(card, "Approve " + destination + " revision", true, () ->
                    confirmAction("Approve " + destination + " revision " + revision.optInt("revisionNumber") + "?",
                        "Only the revision and findings shown here will be approved.", "Approve",
                        () -> run("Approving " + destination + "…", () -> api.approve(target),
                                result -> reloadReviews(destination + " approved."), this::blockIfReviewStale)));
        }
    }

    private void renderFindings(LinearLayout card, JSONObject findings) {
        if (findings == null) {
            addText(card, "Checks pending", 15, SUBTLE, false);
            return;
        }
        String verdict = findings.optString("overallVerdict");
        String summary = "pass".equals(verdict) ? "Checks passed" : "warn".equals(verdict)
                ? "Checks have warnings" : "Checks block approval";
        addHeading(card, summary, 17);
        JSONObject boundary = findings.optJSONObject("boundaryPrecheck");
        if (boundary != null) {
            showFindingList(card, boundary.optJSONArray("blocked"));
            showFindingList(card, boundary.optJSONArray("warnings"));
        }
        for (String key : new String[] {"evidence", "authenticity"}) {
            JSONObject group = findings.optJSONObject(key);
            if (group == null) continue;
            String label = "evidence".equals(key) ? "Evidence" : "Authenticity";
            addText(card, label + ": " + group.optString("summary"), 15, INK, false);
            showFindingList(card, group.optJSONArray("findings"));
        }
    }

    private void showFindingList(LinearLayout card, JSONArray list) {
        for (JSONObject finding : OwnerApi.records(list)) {
            String note = finding.optString("message");
            String suggestion = finding.isNull("suggestion") ? "" : finding.optString("suggestion", "");
            addText(card, suggestion.isEmpty() ? note : note + "\n" + suggestion, 15, INK, false);
        }
    }

    private void reloadReviews(String status) {
        review = null;
        show(Screen.REVIEW, status);
        run("Loading current drafts…", () -> api.reviewBundle(pieceId), bundle -> {
            review = bundle;
            reviewNeedsRefresh = false;
            show(Screen.REVIEW, status);
        }, error -> {
            reviewNeedsRefresh = true;
            show(Screen.REVIEW, status + " Refresh to see the current workspace draft.");
            return true;
        });
    }

    private boolean blockIfReviewStale(Exception error) {
        if (error instanceof OwnerApi.Failure) {
            OwnerApi.Failure failure = (OwnerApi.Failure) error;
            if (failure.stale() || failure.uncertain()) {
                reviewNeedsRefresh = true;
                show(Screen.REVIEW, error.getMessage());
                return true;
            }
        }
        return false;
    }

    private void verifyThenCopy(OwnerApi.Revision target, String destination, boolean manual) {
        run("Confirming approved " + destination + " text…", () -> api.verifyCopy(target), matches -> {
            if (!matches) {
                reviewNeedsRefresh = true;
                show(Screen.REVIEW, "Approval changed. Refresh and review the current draft before copying.");
                return;
            }
            if (manual) {
                selectableApprovedText(target.text, destination);
                return;
            }
            try {
                ClipboardManager clipboard = getSystemService(ClipboardManager.class);
                if (clipboard == null) throw new IllegalStateException("Clipboard unavailable");
                ClipData clip = ClipData.newPlainText("Approved " + destination + " text", target.text);
                PersistableBundle extras = new PersistableBundle();
                extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
                ClipDescription description = clip.getDescription();
                description.setExtras(extras);
                clipboard.setPrimaryClip(clip);
                message("Copied the approved " + destination + " text.");
            } catch (RuntimeException unavailable) {
                message("Clipboard access failed. Select the approved text to copy it manually.");
                selectableApprovedText(target.text, destination);
            }
        }, this::blockIfReviewStale);
    }

    private void selectableApprovedText(String content, String destination) {
        ScrollView container = new ScrollView(this);
        TextView exact = text(content, 17, INK);
        exact.setTextIsSelectable(true);
        exact.setPadding(dp(24), dp(12), dp(24), dp(24));
        container.addView(exact);
        new AlertDialog.Builder(this).setTitle("Approved " + destination + " text")
                .setView(container).setPositiveButton("Done", null).show();
    }

    private void showHistory(String destination, JSONArray history) {
        ScrollView container = new ScrollView(this);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(24), dp(12), dp(24), dp(24));
        container.addView(list);
        for (JSONObject revision : OwnerApi.records(history)) {
            addHeading(list, "Revision " + revision.optInt("revisionNumber"), 17);
            addText(list, OwnerApi.approvedText(revision), 16, INK, false);
        }
        new AlertDialog.Builder(this).setTitle(destination + " revision history")
                .setView(container).setPositiveButton("Done", null).show();
    }

    private static final class DraftEdit {
        OwnerApi.Revision base;
        final String destination;
        final List<String> segments = new ArrayList<>();
        String content;
        boolean thread;
        boolean needsRefresh;
        OwnerApi.Revision replacement;

        DraftEdit(OwnerApi.Revision base, JSONObject revision, String destination) {
            this.base = base;
            this.destination = destination;
            this.content = revision.optString("content");
            JSONArray stored = revision.optJSONArray("segments");
            thread = "thread".equals(revision.optString("format")) && stored != null && stored.length() >= 2;
            if (thread) {
                for (int index = 0; index < stored.length(); index++) segments.add(stored.optString(index));
            }
        }

        JSONArray payload() {
            return thread ? new JSONArray(segments) : null;
        }
    }

    private void openEdit(OwnerApi.Revision target, JSONObject revision, String destination, DraftEdit existing) {
        DraftEdit edit = existing == null ? new DraftEdit(target, revision, destination) : existing;
        if (!edit.base.revisionId.equals(target.revisionId)) {
            edit.replacement = target;
            edit.needsRefresh = true;
        }
        activeEdit = edit;
        show(Screen.EDIT);
    }

    private void renderEdit() {
        DraftEdit edit = activeEdit;
        if (edit == null) return;
        heading("Edit " + edit.destination + " draft", 27);
        paragraph("Saving creates a revised draft. Read and approve the new revision before copying.");
        if (edit.thread) {
            for (int index = 0; index < edit.segments.size(); index++) {
                final int part = index;
                field(body, "Thread post " + (index + 1), edit.segments.get(index), 280, true,
                        InputType.TYPE_CLASS_TEXT, value -> {
                            edit.segments.set(part, value);
                            edits.put(edit.base.variantId, edit);
                        });
            }
        } else {
            int maxLength = "X".equals(edit.destination) ? 280 : 12_000;
            field(body, "Draft text", edit.content, maxLength, true, InputType.TYPE_CLASS_TEXT, value -> {
                edit.content = value;
                edits.put(edit.base.variantId, edit);
            });
        }

        if (edit.replacement != null) {
            heading("Newer revision in workspace", 20);
            paragraph(edit.replacement.text);
            addAction(body, "Use this revision as the edit base", false, () ->
                    confirmAction("Use the newer revision?",
                            "Your typed text stays in this form. Check that it still fits the newer workspace draft before saving.",
                            "Use newer revision", () -> {
                                edit.base = edit.replacement;
                                edit.replacement = null;
                                edit.needsRefresh = false;
                                show(Screen.EDIT, "Edit base updated. Read your text before saving.");
                            }));
        } else if (edit.needsRefresh) {
            addAction(body, "Refresh current revision", true, () -> reconcileEdit(edit));
        } else {
            addAction(body, "Save draft edit", true, () -> saveEdit(edit));
        }
        addAction(body, "Back to review", false, () -> show(Screen.REVIEW));
        addAction(body, "Discard unsaved edit", false, () ->
                confirmAction("Discard unsaved edit?", "The saved workspace revision will stay as it is.",
                        "Discard edit", () -> {
                            edits.remove(edit.base.variantId);
                            activeEdit = null;
                            loadReview();
                        }));
    }

    private void reconcileEdit(DraftEdit edit) {
        run("Finding the current revision…", () -> api.reviewBundle(pieceId), bundle -> {
            review = bundle;
            reviewNeedsRefresh = false;
            for (JSONObject entry : OwnerApi.records(bundle.optJSONArray("variants"))) {
                JSONObject variant = entry.optJSONObject("variant");
                JSONObject current = entry.optJSONObject("currentRevision");
                if (variant == null || current == null || !edit.base.variantId.equals(variant.optString("platformVariantId"))) continue;
                OwnerApi.Revision ref = new OwnerApi.Revision(pieceId, variant, current, null);
                if (!ref.revisionId.equals(edit.base.revisionId)) edit.replacement = ref;
                else edit.needsRefresh = false;
                show(Screen.EDIT, edit.replacement == null ? "Your edit is still based on the current revision." : "Compare your edit with the newer workspace revision.");
                return;
            }
            message("This destination no longer has a current draft. Your unsaved text is still here.");
        });
    }

    private void saveEdit(DraftEdit edit) {
        if (edit.thread ? edit.segments.stream().anyMatch(value -> value.trim().isEmpty()) : edit.content.trim().isEmpty()) {
            message("Add text to each post before saving.");
            return;
        }
        hideKeyboard();
        run("Saving draft revision…", () -> api.edit(edit.base, edit.content, edit.payload()), result -> {
            edits.remove(edit.base.variantId);
            activeEdit = null;
            reloadReviews("Draft edit saved. Review the new revision and its findings.");
        }, error -> {
            if (error instanceof OwnerApi.Failure) {
                OwnerApi.Failure failure = (OwnerApi.Failure) error;
                if (failure.stale() || failure.uncertain()) {
                    edit.needsRefresh = true;
                    edits.put(edit.base.variantId, edit);
                    reviewNeedsRefresh = true;
                    show(Screen.EDIT, "Refresh the draft before saving again. Your typed edit is still here.");
                    return true;
                }
            }
            return false;
        });
    }

    private static String destinationLabel(String destination) {
        if ("linkedin".equals(destination)) return "LinkedIn";
        if ("x".equals(destination)) return "X";
        return destination;
    }

    private void show(Screen target) {
        show(target, "");
    }

    private void show(Screen target, String feedbackText) {
        screen = target;
        notice = feedbackText;
        render();
    }

    private interface Load<T> { T get() throws IOException; }
    private interface Recovery { boolean handle(Exception error); }

    private <T> void run(String working, Load<T> request, Consumer<T> complete) {
        run(working, request, complete, error -> false);
    }

    private <T> void run(String working, Load<T> request, Consumer<T> complete, Recovery recovery) {
        if (busy) return;
        busy = true;
        message(working);
        progress.setVisibility(View.VISIBLE);
        for (View view : controls) view.setEnabled(false);
        requests.execute(() -> {
            try {
                T result = request.get();
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    finishRequest();
                    message("");
                    complete.accept(result);
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    finishRequest();
                    if (error instanceof OwnerApi.Failure && ((OwnerApi.Failure) error).requiresUnlock() && screen != Screen.UNLOCK) {
                        returnAfterUnlock = screen;
                        show(Screen.UNLOCK, "Your owner session ended. Unlock again to continue.");
                    } else if (!recovery.handle(error)) {
                        message(error instanceof OwnerApi.Failure ? error.getMessage()
                                : "Could not complete the workspace request. Refresh and try again.");
                    }
                });
            }
        });
    }

    private void finishRequest() {
        busy = false;
        progress.setVisibility(View.GONE);
        for (View view : controls) view.setEnabled(true);
    }

    private void confirmAction(String title, String content, String confirm, Runnable work) {
        if (busy) return;
        new AlertDialog.Builder(this).setTitle(title).setMessage(content)
                .setNegativeButton("Cancel", null).setPositiveButton(confirm, (dialog, which) -> work.run()).show();
    }

    private void message(String value) {
        notice = value;
        feedback.setText(value);
        feedback.setVisibility(value.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private void hideKeyboard() {
        View focus = getCurrentFocus();
        InputMethodManager input = getSystemService(InputMethodManager.class);
        if (focus != null && input != null) input.hideSoftInputFromWindow(focus.getWindowToken(), 0);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private TextView text(String content, int size, int color) {
        TextView view = new TextView(this);
        view.setText(content);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setLineSpacing(dp(3), 1f);
        return view;
    }

    private void addText(LinearLayout parent, String content, int size, int color, boolean bold) {
        if (content == null || content.isEmpty()) return;
        TextView view = text(content, size, color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.setMargins(0, 0, 0, dp(11));
        parent.addView(view, params);
    }

    private void addHeading(LinearLayout parent, String value, int size) {
        TextView view = text(value, size, INK);
        view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        if (Build.VERSION.SDK_INT >= 28) view.setAccessibilityHeading(true);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.setMargins(0, dp(6), 0, dp(8));
        parent.addView(view, params);
    }

    private void heading(String value, int size) {
        addHeading(body, value, size);
    }

    private void paragraph(String value) {
        addText(body, value, 16, SUBTLE, false);
    }

    private EditText field(LinearLayout parent, String label, String value, int limit, boolean multiline, int type, Consumer<String> changed) {
        TextView prompt = text(label, 15, INK);
        prompt.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        EditText input = new EditText(this);
        input.setId(View.generateViewId());
        prompt.setLabelFor(input.getId());
        parent.addView(prompt);
        input.setTextColor(INK);
        input.setTextSize(16);
        input.setBackground(focusSurface(Color.WHITE, LINE));
        input.setPadding(dp(12), dp(11), dp(12), dp(11));
        input.setInputType(type | (multiline ? InputType.TYPE_TEXT_FLAG_MULTI_LINE : 0));
        if (multiline) {
            input.setMinLines(3);
            input.setMaxLines(8);
            input.setGravity(android.view.Gravity.TOP);
        } else {
            input.setSingleLine(true);
        }
        input.setMinHeight(dp(48));
        input.setFilters(new InputFilter[] {new InputFilter.LengthFilter(limit)});
        input.setText(value);
        if (changed != null) input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence sequence, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence sequence, int start, int before, int count) { changed.accept(sequence.toString()); }
            @Override public void afterTextChanged(Editable text) {}
        });
        controls.add(input);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.setMargins(0, dp(4), 0, dp(12));
        parent.addView(input, params);
        return input;
    }

    private GradientDrawable surface(int fill, int border) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(fill);
        shape.setCornerRadius(dp(12));
        shape.setStroke(dp(1), border);
        return shape;
    }

    private android.graphics.drawable.StateListDrawable focusSurface(int fill, int border) {
        android.graphics.drawable.StateListDrawable states = new android.graphics.drawable.StateListDrawable();
        GradientDrawable focused = surface(fill, border);
        focused.setStroke(dp(2), fill == ACCENT ? INK : ACCENT);
        states.addState(new int[] {android.R.attr.state_focused}, focused);
        states.addState(new int[] {android.R.attr.state_enabled}, surface(fill, border));
        states.addState(new int[0], surface(0xffa2aaa3, border));
        return states;
    }

    private LinearLayout card(LinearLayout parent) {
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(LinearLayout.VERTICAL);
        view.setBackground(surface(Color.WHITE, LINE));
        view.setPadding(dp(14), dp(10), dp(14), dp(12));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.setMargins(0, dp(9), 0, dp(8));
        parent.addView(view, params);
        return view;
    }

    private Button button(String label, boolean main, Runnable action) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextColor(main ? Color.WHITE : INK);
        button.setTextSize(15);
        button.setAllCaps(false);
        button.setMinHeight(dp(48));
        button.setPadding(dp(12), dp(8), dp(12), dp(8));
        button.setBackground(new android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(main ? 0x40ffffff : 0x302b5745),
                focusSurface(main ? ACCENT : Color.WHITE, main ? ACCENT : LINE), null));
        button.setOnClickListener(view -> {
            if (!busy) action.run();
        });
        controls.add(button);
        return button;
    }

    private void addAction(LinearLayout parent, String name, boolean main, Runnable action) {
        Button button = button(name, main, action);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.setMargins(0, dp(4), 0, dp(5));
        parent.addView(button, params);
    }
}
