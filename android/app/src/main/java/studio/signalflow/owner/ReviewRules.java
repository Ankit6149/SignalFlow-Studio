package studio.signalflow.owner;

import java.util.List;

final class ReviewRules {
    private ReviewRules() {}

    static String copyText(String content, List<String> segments) {
        return segments.isEmpty() ? content : String.join("\n\n", segments);
    }

    static boolean matchesApproved(String variant, String revision, String text,
            String currentVariant, String currentRevision, String currentText, String status) {
        return !text.isEmpty() && "approved".equals(status) && variant.equals(currentVariant)
                && revision.equals(currentRevision) && text.equals(currentText);
    }

    static boolean canApprove(boolean current, boolean planningCurrent, boolean mediaBlocked,
            String revisionId, String reviewedRevisionId, String reviewId, String verdict) {
        return current && planningCurrent && !mediaBlocked && !reviewId.isEmpty() && !revisionId.isEmpty()
                && revisionId.equals(reviewedRevisionId) && ("pass".equals(verdict) || "warn".equals(verdict));
    }
}
