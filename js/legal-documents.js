(() => {
    let loadPromise;

    window.loadLegalDocuments = () => {
        if (!loadPromise) {
            loadPromise = fetch('/legal-documents.html')
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`Failed to load legal documents (${response.status}).`);
                    }
                    return response.text();
                })
                .then(markup => {
                    const source = new DOMParser().parseFromString(markup, 'text/html');
                    ['terms', 'privacy'].forEach(kind => {
                        const documentContent = source.getElementById(`${kind}-document`);
                        if (!documentContent) {
                            throw new Error(`The ${kind} document is missing.`);
                        }
                        document.querySelectorAll(`[data-legal-content="${kind}"]`).forEach(target => {
                            target.innerHTML = documentContent.innerHTML;
                        });
                    });
                })
                .catch(error => {
                    document.querySelectorAll('[data-legal-content]').forEach(target => {
                        target.textContent = 'Unable to load this document. Please try again.';
                    });
                    loadPromise = undefined;
                    throw error;
                });
        }

        return loadPromise;
    };
})();
