const SearchHistory = require('../models/searchHistory');

// Get search history for a user
exports.getSearchHistory = async (req, res) => {
    try {
        const userId = req.user.id; // Assuming user is authenticated
        const history = await SearchHistory.find({ user: userId }).sort({ createdAt: -1 });
        res.status(200).json(history);
    } catch (error) {
        console.error('Error fetching search history:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// Add a new search to history
exports.addSearchHistory = async (req, res) => {
    try {
        const { searchText } = req.body;
        const userId = req.user.id; // Assuming user is authenticated

        if (!searchText) {
            return res.status(400).json({ message: 'Search text is required' });
        }

        const newHistory = new SearchHistory({
            user: userId,
            searchText
        });

        await newHistory.save();
        res.status(201).json({ message: 'Search saved', history: newHistory });
    } catch (error) {
        console.error('Error adding search history:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// Delete a specific search entry
exports.deleteSearchHistory = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const historyEntry = await SearchHistory.findOne({ _id: id, user: userId });

        if (!historyEntry) {
            return res.status(404).json({ message: 'History entry not found' });
        }

        await historyEntry.deleteOne();
        res.status(200).json({ message: 'History deleted successfully' });
    } catch (error) {
        console.error('Error deleting search history:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// Clear all search history for a user
exports.clearSearchHistory = async (req, res) => {
    try {
        const userId = req.user.id;
        await SearchHistory.deleteMany({ user: userId });

        res.status(200).json({ message: 'All search history cleared' });
    } catch (error) {
        console.error('Error clearing search history:', error);
        res.status(500).json({ message: 'Server error' });
    }
};